// Expo and Metro must agree that this folder, not the monorepo root, is where bundles are served from.
process.env.EXPO_NO_METRO_WORKSPACE_ROOT = "1";

const { getDefaultConfig } = require("expo/metro-config");
const path = require("path");

const projectRoot = __dirname;
const monorepoRoot = path.resolve(projectRoot, "../..");

const config = getDefaultConfig(projectRoot);
config.projectRoot = projectRoot;
config.watchFolders = [
  projectRoot,
  path.resolve(monorepoRoot, "packages"),
  path.resolve(monorepoRoot, "node_modules"),
];
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, "node_modules"),
  path.resolve(monorepoRoot, "node_modules"),
  path.resolve(monorepoRoot, "node_modules/.pnpm/node_modules"),
];
config.resolver.unstable_enableSymlinks = true;
config.resolver.unstable_enablePackageExports = true;

// The website uses React 19 and the app React 18. A library that does not declare React would get
// whichever copy pnpm hoisted, and two Reacts in one bundle crash the app on launch.
const ownReact = path.join(projectRoot, "package.json");
config.resolver.resolveRequest = (context, moduleName, platform) =>
  context.resolveRequest(
    /^(react|react-dom)(\/|$)/.test(moduleName) ? { ...context, originModulePath: ownReact } : context,
    moduleName,
    platform
  );

config.server = {
  ...config.server,
  unstable_serverRoot: projectRoot,
};

module.exports = config;
