import { contextBridge, ipcRenderer } from "electron";
import type { Cmd } from "../src/model";
contextBridge.exposeInMainWorld("tnote", {
  run: (c: Cmd, epoch?: string) => ipcRenderer.invoke("journal", c, epoch),
  onRefresh: (fn: () => void) => {
    const listener = () => fn();
    ipcRenderer.on("refresh", listener);
    return () => {
      ipcRenderer.off("refresh", listener);
    };
  },
});
