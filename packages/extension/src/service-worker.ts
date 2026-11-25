/*
 * Hodoku Revisited. GPL-3.0-or-later; see LICENSE.
 * MV3 service worker. It owns no puzzle state: everything the player can lose lives in
 * chrome.storage.local, written by the side panel. Its only job is the action-click behavior.
 */

async function openPanelOnActionClick(): Promise<void> {
  try {
    await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
  } catch (error) {
    console.error('Hodoku Revisited: could not set the side panel behavior.', error);
  }
}

chrome.runtime.onInstalled.addListener(() => {
  void openPanelOnActionClick();
});

chrome.runtime.onStartup.addListener(() => {
  void openPanelOnActionClick();
});
