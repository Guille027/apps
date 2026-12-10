const { contextBridge, ipcRenderer } = require('electron');
const call = (ch) => (...a) => ipcRenderer.invoke(ch, ...a);
contextBridge.exposeInMainWorld('surco', {
  gateCheck: call('gate:check'), gateSubmit: call('gate:submit'),
  cfgGet: call('cfg:get'), cfgSet: call('cfg:set'), pickRoot: call('cfg:pickRoot'),
  openFolder: call('shell:open'), showFile: call('shell:show'),
  lib: call('lib:get'),
  listCreate: call('list:create'), listRename: call('list:rename'), listDelete: call('list:delete'),
  listAdd: call('list:add'), listRemove: call('list:remove'), listOrder: call('list:order'),
  songDelete: call('song:delete'), cloudAdd: call('cloud:add'), cloudSetVideo: call('cloud:setVideo'), metaSet: call('meta:set'),
  playLog: call('play:log'), recsSet: call('recs:set'),
  download: call('dl:start'), jobs: call('dl:jobs'),
  ytSearch: call('yt:search'), ytFind: call('yt:find'), ytAlt: call('yt:alt'), ytWarm: call('yt:warm'), ytForget: call('yt:forget'),
  dataExport: call('data:export'), dataImport: call('data:import'),
  json: call('http:json'), audioLocal: call('audio:local'),
  on: (ch, f) => { const h = (_, ...a) => f(...a); ipcRenderer.on(ch, h); return () => ipcRenderer.removeListener(ch, h); },
});
