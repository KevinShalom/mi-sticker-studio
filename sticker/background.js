chrome.action.onClicked.addListener(async () => {
  const url = chrome.runtime.getURL("editor.html");
  const [abierta] = await chrome.tabs.query({ url });
  if (abierta) {
    await chrome.tabs.update(abierta.id, { active: true });
    await chrome.windows.update(abierta.windowId, { focused: true });
  } else chrome.tabs.create({ url });
});
