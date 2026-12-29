"use strict";

const { contextBridge, ipcRenderer } = require("electron");

// 只把主进程的状态订阅暴露给渲染进程，保持上下文隔离。
contextBridge.exposeInMainWorld("petAPI", {
  onState(callback) {
    const listener = (_event, nextState) => callback(nextState);
    ipcRenderer.on("pet:state", listener);
    return () => ipcRenderer.removeListener("pet:state", listener);
  },
});
