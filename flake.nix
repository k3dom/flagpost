{
  description = "Development environment for flagpost";
  inputs = {
    nixpkgs.url = "github:nixos/nixpkgs/nixos-unstable";
  };
  outputs = {nixpkgs, ...}: let
    eachSupportedSystem = f:
      nixpkgs.lib.genAttrs nixpkgs.lib.systems.flakeExposed (
        system: f {pkgs = import nixpkgs {inherit system;};}
      );
  in {
    packages = eachSupportedSystem ({pkgs}: {
      default = pkgs.callPackage ./nix/package.nix {};
    });
    devShells = eachSupportedSystem ({pkgs}: {
      default = pkgs.mkShell {
        packages = with pkgs;
          [
            nodejs_26
            pnpm_12
          ]
          ++ lib.optional stdenv.hostPlatform.isLinux chromium;

        env =
          {
            pnpm_config_update_notifier = "false";
            WXT_TELEMETRY_DISABLED = "1";
          }
          // pkgs.lib.optionalAttrs pkgs.stdenv.hostPlatform.isLinux {
            CHROMIUM_PATH = pkgs.lib.getExe pkgs.chromium;
          };

        shellHook = ''
          # Check pnpm dependencies
          if [ ! -d node_modules ] || {
            [ -f pnpm-lock.yaml ] && [ pnpm-lock.yaml -nt node_modules/.modules.yaml ]
          }; then
            echo "warn: Dependencies may be out of date. Run 'pnpm i' to update."
          fi
        '';
      };
    });
    formatter = eachSupportedSystem ({pkgs}: pkgs.alejandra);
  };
}
