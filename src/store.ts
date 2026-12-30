import {
  Array,
  Context,
  DateTime,
  Effect,
  HashMap,
  Layer,
  Option,
  pipe,
  Queue,
  Record,
  Schema,
  Semaphore,
  Stream,
  SubscriptionRef,
} from 'effect'
import { browser, type Browser } from 'wxt/browser'

export const Settings = Schema.Struct({
  /** `Cover` puts a post behind a View button, `Hide` removes it. */
  mode: Schema.Literals(['Cover', 'Hide']),
  /** Ids of places. */
  blocked: Schema.Array(Schema.String),
})
export type Settings = typeof Settings.Type

export const Account = Schema.Struct({
  /** Where X says the account is based, none if X doesn't say. */
  basedIn: Schema.OptionFromNullOr(Schema.String),
  checkedAt: Schema.DateTimeUtcFromMillis,
})
export type Account = typeof Account.Type

export const Pause = Schema.Struct({
  reason: Schema.Literals([
    'RateLimitedError',
    'SignedOutError',
    'UnavailableError',
    'UnsupportedError',
  ]),
  until: Schema.DateTimeUtcFromMillis,
})
export type Pause = typeof Pause.Type

export interface State {
  readonly settings: Settings
  /** The last time lookups had to stop, which may be over. */
  readonly pause: Option.Option<Pause>
  /** Looked up accounts by lowercase handle. */
  readonly accounts: HashMap.HashMap<string, Account>
}

export class StoreError extends Schema.TaggedError<StoreError>()('StoreError', {
  cause: Schema.Defect(),
}) {
  override get message(): string {
    return `The browser's extension storage failed: ${globalThis.String(this.cause)}`
  }
}

const ACCOUNT_KEY = /^account:(.+)$/

/** The pause that lookups are in, none if the last one is over. */
export const activePause = (state: State, now: DateTime.Utc) =>
  Option.filter(state.pause, (pause) =>
    DateTime.isGreaterThan(pause.until, now)
  )

const initial: State = {
  settings: { mode: 'Cover', blocked: [] },
  pause: Option.none(),
  accounts: HashMap.empty(),
}

/** Applies stored items, where undefined stands for a removed one. */
const apply = (
  state: State,
  items: Readonly<Record<string, unknown>>
): State => ({
  settings:
    'settings' in items
      ? pipe(
          Option.fromUndefinedOr(items['settings']),
          Option.map(Schema.decodeUnknownSync(Settings)),
          Option.getOrElse(() => initial.settings)
        )
      : state.settings,
  pause:
    'pause' in items
      ? Schema.decodeUnknownOption(Pause)(items['pause'])
      : state.pause,
  accounts: HashMap.mutate(state.accounts, (accounts) => {
    for (const [key, item] of Record.toEntries(items)) {
      const handle = ACCOUNT_KEY.exec(key)?.[1]
      if (handle !== undefined) {
        Option.match(Schema.decodeUnknownOption(Account)(item), {
          onNone: () => HashMap.remove(accounts, handle),
          onSome: (account) => HashMap.set(accounts, handle, account),
        })
      }
    }
  }),
})

/**
 * State that all tabs and the popup share through the browser's extension
 * storage.
 */
export class Store extends Context.Service<Store>()('flagpost/Store', {
  make: Effect.fnUntraced(function* (area: Browser.storage.StorageArea) {
    const use = <A>(f: (area: Browser.storage.StorageArea) => Promise<A>) =>
      Effect.tryPromise({
        try: () => f(area),
        catch: (cause) => new StoreError({ cause }),
      })

    const state = yield* SubscriptionRef.make(initial)

    yield* Stream.callback<Record<string, unknown>>((queue) => {
      const listener = (
        changes: Record<string, Browser.storage.StorageChange>
      ) => {
        Queue.offerUnsafe(
          queue,
          Record.map(changes, (change): unknown => change.newValue)
        )
      }
      return Effect.acquireRelease(
        Effect.sync(() => {
          area.onChanged.addListener(listener)
        }),
        () =>
          Effect.sync(() => {
            area.onChanged.removeListener(listener)
          })
      )
    }).pipe(
      Stream.runForEach((items) =>
        SubscriptionRef.update(state, (current) => apply(current, items))
      ),
      Effect.forkScoped({ startImmediately: true })
    )

    const stored = yield* use((storage) =>
      storage.get<Record<string, unknown>>(null)
    )
    yield* SubscriptionRef.update(state, (current) => apply(current, stored))

    const now = yield* DateTime.now
    const expired = pipe(
      SubscriptionRef.getUnsafe(state).accounts,
      HashMap.filter((account) =>
        pipe(
          account.checkedAt,
          DateTime.add({ days: Option.isSome(account.basedIn) ? 30 : 1 }),
          DateTime.isLessThan(now)
        )
      ),
      HashMap.keys,
      Array.fromIterable
    )
    if (Array.isArrayNonEmpty(expired)) {
      yield* SubscriptionRef.update(state, (current) => ({
        ...current,
        accounts: HashMap.removeMany(current.accounts, expired),
      }))
      yield* use((storage) =>
        storage.remove(Array.map(expired, (handle) => `account:${handle}`))
      )
    }

    // Applied here too, because the change event can come after `set` returns
    const write = Effect.fnUntraced(function* (items: Record<string, unknown>) {
      yield* use((storage) => storage.set(items))
      yield* SubscriptionRef.update(state, (current) => apply(current, items))
    })

    const setSettings = Effect.fn('Store.setSettings')(function* (
      settings: Settings
    ) {
      yield* write({
        settings: yield* Schema.encodeEffect(Settings)(settings).pipe(
          Effect.orDie
        ),
      })
    })

    const pauseLock = yield* Semaphore.make(1)
    /** Keeps the current pause if it lasts longer. */
    const setPause = Effect.fn('Store.setPause')(function* (pause: Pause) {
      const current = SubscriptionRef.getUnsafe(state).pause
      if (
        Option.exists(current, ({ until }) =>
          DateTime.isGreaterThan(until, pause.until)
        )
      ) {
        return
      }
      yield* write({
        pause: yield* Schema.encodeEffect(Pause)(pause).pipe(Effect.orDie),
      })
    }, pauseLock.withPermits(1))

    const setAccount = Effect.fn('Store.setAccount')(function* (
      handle: string,
      account: Account
    ) {
      yield* write({
        [`account:${handle}`]: yield* Schema.encodeEffect(Account)(
          account
        ).pipe(Effect.orDie),
      })
    })

    return { state, setSettings, setPause, setAccount }
  }),
}) {}

export const layer = Layer.effect(
  Store,
  Effect.suspend(() => Store.make(browser.storage.local))
)
