// This file is auto-generated. Do not edit manually.
// Generated on: 2026-12-08T12:27:30.305Z

/**
 * Application version from package.json
 */
export const VERSION = '2.8.0';

/**
 * Build timestamp
 */
export const BUILD_TIMESTAMP = '2026-12-08T12:27:30.305Z';

/**
 * Returns the application version with build information
 */
export const getVersionString = (): string => {
  return `v${VERSION} (Built: ${new Date(BUILD_TIMESTAMP).toLocaleString()})`;
};
