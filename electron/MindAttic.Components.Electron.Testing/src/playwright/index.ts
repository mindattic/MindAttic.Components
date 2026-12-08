/**
 * `@mindattic/electron-testing/playwright`: Playwright-for-Electron fixtures that launch a built kit app with isolated
 * folders and attach its screenshot, consoles and logs when a test fails. @playwright/test is a peer, needed only for
 * this entry. Tests run only when the owner asks (golden rule).
 */
export * from './artifacts.js';
export * from './fixtures.js';
export * from './launchApp.js';
export * from './bridgeHelpers.js';
export * from './fakeHostFixture.js';
