const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('api', {
  healthCheck: () => ipcRenderer.invoke('health-check'),
  onPhoneConnected: (callback) => ipcRenderer.on('phone-connected', (_event, phone) => callback(phone)),
})
