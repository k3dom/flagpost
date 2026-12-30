import {
  Array,
  Context,
  DateTime,
  Duration,
  Effect,
  HashMap,
  Layer,
  Option,
  pipe,
  Queue,
  Record,
  Schema,
  Stream,
  String,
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
  reason: Schema.Literals(['RateLimited', 'SignedOut', 'Unavailable']),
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

const ACCOUNT_PREFIX = 'account:'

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
          items['settings'],
          Schema.decodeUnknownOption(Settings),
          Option.getOrElse(() => initial.settings)
        )
      : state.settings,
  pause:
    'pause' in items
      ? Schema.decodeUnknownOption(Pause)(items['pause'])
      : state.pause,
  accounts: HashMap.mutate(state.accounts, (accounts) => {
    for (const [key, item] of Record.toEntries(items)) {
      if (String.startsWith(ACCOUNT_PREFIX)(key)) {
        const handle = key.slice(ACCOUNT_PREFIX.length)
        Option.match(Schema.decodeUnknownOption(Account)(item), {
          onNone: () => HashMap.remove(accounts, handle),
          onSome: (account) => HashMap.set(accounts, handle, account),
        })
      }
    }
  }),
})

const isExpired = (account: Account, now: DateTime.Utc) =>
  DateTime.isLessThan(
    DateTime.addDuration(
      account.checkedAt,
      Option.isSome(account.basedIn) ? Duration.days(30) : Duration.days(1)
    ),
    now
  )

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
      HashMap.filter((account) => isExpired(account, now)),
      HashMap.keys,
      Array.fromIterable
    )
    if (Array.isArrayNonEmpty(expired)) {
      yield* SubscriptionRef.update(state, (current) => ({
        ...current,
        accounts: HashMap.removeMany(current.accounts, expired),
      }))
      yield* use((storage) =>
        storage.remove(
          Array.map(expired, (handle) => `${ACCOUNT_PREFIX}${handle}`)
        )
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

    const setPause = Effect.fn('Store.setPause')(function* (pause: Pause) {
      yield* write({
        pause: yield* Schema.encodeEffect(Pause)(pause).pipe(Effect.orDie),
      })
    })

    const setAccount = Effect.fn('Store.setAccount')(function* (
      handle: string,
      account: Account
    ) {
      yield* write({
        [`${ACCOUNT_PREFIX}${handle}`]: yield* Schema.encodeEffect(Account)(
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
