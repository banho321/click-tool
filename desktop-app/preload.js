const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  // Action APIs
  likeFacebookPost: (url, accountId) => ipcRenderer.invoke('like-post', url, accountId),
  autoCommentOnPost: (url, comment, accountId) => ipcRenderer.invoke('auto-comment', url, comment, accountId),
  autoSharePost: (url, accountId) => ipcRenderer.invoke('auto-share', url, accountId),

  // Account Management APIs
  addFacebookAccount: () => ipcRenderer.invoke('add-facebook-account'),
  getFacebookAccounts: (userId) => ipcRenderer.invoke('get-facebook-accounts', userId),
  deleteFacebookAccount: (accountId) => ipcRenderer.invoke('delete-facebook-account', accountId)
});
