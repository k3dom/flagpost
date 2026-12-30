{
  lib,
  stdenvNoCC,
  nodejs_26,
  pnpm_12,
  fetchPnpmDeps,
  pnpmConfigHook,
}: let
  root = ../.;
in
  stdenvNoCC.mkDerivation (finalAttrs: {
    pname = "flagpost";
    inherit (lib.importJSON (root + "/package.json")) version;

    src = lib.fileset.toSource {
      inherit root;
      fileset = lib.fileset.unions [
        (root + "/package.json")
        (root + "/pnpm-lock.yaml")
        (root + "/pnpm-workspace.yaml")
        (root + "/public")
        (root + "/src")
        (root + "/tsconfig.json")
        (root + "/wxt.config.ts")
      ];
    };

    pnpmDeps = fetchPnpmDeps {
      inherit (finalAttrs) pname version src;
      pnpm = pnpm_12;
      fetcherVersion = 4;
      hash = "sha256-5lQUxqXta5LPS7y+v44j7SdlO2G4oud6Nq54971l4Yo=";
    };

    nativeBuildInputs = [
      nodejs_26
      pnpm_12
      pnpmConfigHook
    ];

    env = {
      pnpm_config_pm_on_fail = "ignore";
      WXT_TELEMETRY_DISABLED = "1";
    };

    buildPhase = ''
      runHook preBuild
      node_modules/.bin/wxt build
      runHook postBuild
    '';

    # The unpacked extension, for `--load-extension`
    installPhase = ''
      runHook preInstall
      cp -r .output/chrome-mv3 $out
      runHook postInstall
    '';

    meta = {
      description = "Chrome extension that shows where X accounts are based and blocks posts by country";
      homepage = "https://github.com/k3dom/flagpost";
    };
  })
