const { contextBridge, ipcRenderer } = require('electron')

const call = (channel) => (...args) => ipcRenderer.invoke(channel, ...args)
const listen = (channel) => (callback) => ipcRenderer.on(channel, (_event, ...args) => callback(...args))

contextBridge.exposeInMainWorld('api', {
  status: call('status'),
  create: call('create'),
  unlock: call('unlock'),
  lock: call('lock'),
  saveNote: call('save-note'),
  deleteNote: call('delete-note'),
  clearDraft: call('clear-draft'),
  copy: call('copy'),
  openBackups: call('open-backups'),
  shareStart: call('share-start'),
  shareStop: call('share-stop'),
  shareFile: call('share-file'),
  healthCheck: call('health-check'),
  healthStop: call('health-stop'),
  setDirty: (value) => ipcRenderer.send('dirty', value),
  onLockRequest: listen('lock-request'),
  onShareStatus: listen('share-status'),
  onPhoneConnected: listen('phone-connected'),
})
