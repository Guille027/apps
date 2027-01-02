// Lo que hace falta para saber qué le pasa al servidor, en texto, sin claves ni direcciones.
const fs = require('fs'), path = require('path'), os = require('os'), { execFile } = require('child_process');
const DIR = process.env.SURCO_DATOS || path.join(process.env.HOME || '.', '.surco');
const manda = (c, a) => new Promise(r => execFile(c, a, { timeout: 6000 }, (e, o) => r(e ? '' : String(o).trim())));
const mide = async (n, u, o) => { const t = Date.now(); try { const r = await fetch(u, { ...o, signal: AbortSignal.timeout(8000) }); return `${n}: ${r.status}, ${Date.now() - t} ms`; } catch (e) { return `${n}: FALLA (${e.name === 'TimeoutError' ? 'no contesta' : (e.cause && e.cause.code) || e.message})`; } };
module.exports = async version => {
  let log = ''; try { log = fs.readFileSync(path.join(DIR, 'registro.txt'), 'utf8').slice(-400000); } catch {}
  let cfg = {}; try { cfg = JSON.parse(fs.readFileSync(path.join(DIR, 'config.json'), 'utf8')); } catch {}
  const tapa = t => { for (const x of [cfg.token, cfg.latido]) if (x) t = t.replaceAll(x, '***'); return t.replace(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/g, m => '(túnel ' + m.slice(8, 13) + '…)'); };
  const dia = Date.now() - 864e5, ls = log.split('\n').filter(l => { const t = Date.parse((/^\d{4}-\d\d-\d\dT[\d:.]+Z?/.exec(l) || [''])[0].replace(/Z?$/, 'Z')); return !t || t > dia; }), cuenta = r => ls.filter(l => r.test(l)).length;
  const a = Date.now(); await new Promise(r => setTimeout(r, 200)); const retraso = Date.now() - a - 200;
  const [esp, android, modelo, ps, ...red] = await Promise.all([manda('df', ['-h', DIR]), manda('getprop', ['ro.build.version.release']), manda('getprop', ['ro.product.model']), manda('ps', ['-A', '-o', 'pcpu,rss,args']),
    mide('YouTube', 'https://www.youtube.com/generate_204'), mide('Deezer', 'https://api.deezer.com/infos'), mide('DuckDNS', 'https://www.duckdns.org/')]);
  return tapa(['Surco ' + version + ', Node ' + process.version, `${modelo || os.type()} ${android ? 'Android ' + android : process.platform}, ${os.cpus().length || '?'} núcleos`,
    `Encendido hace ${Math.round(process.uptime() / 60)} min. Memoria libre ${Math.round(os.freemem() / 1e6)} de ${Math.round(os.totalmem() / 1e6)} MB. Retraso ${retraso} ms`, 'Disco: ' + esp.split('\n').pop().replace(/\s+/g, ' '),
    `En las últimas 24 h: ${cuenta(/servidor se ha parado/)} paradas del servidor, ${cuenta(/túnel se ha cortado/)} cortes del túnel, ${cuenta(/túnel no responde/)} túneles colgados, ${cuenta(/hay otro servidor/)} avisos de otro servidor`,
    (n => `El móvil se ha dormido ${n.length} veces` + (n.length ? `, ${n.reduce((a, b) => a + b, 0)} min en total (mira los ajustes de batería)` : ''))(ls.map(l => +(/se ha dormido (\d+) min/.exec(l) || [])[1]).filter(Boolean)),
    `Certificado: ${fs.existsSync(path.join(DIR, 'cert', 'cadena.pem')) ? 'sí' : 'no'}. Voz: ${fs.existsSync(path.join(DIR, 'voz2', 'lista')) ? 'nueva' : fs.existsSync(path.join(DIR, 'voz', 'lista')) ? 'antigua' : 'NO ESTÁ'}`, ...red,
    'Avisos si se para: ' + (cfg.latido ? 'sí' : 'no'), '--- programas', ...ps.split('\n').filter(l => /node|cloudflared|ffmpeg|yt-dlp|python/.test(l)).slice(0, 14).map(l => l.trim().slice(0, 110)), '--- últimas líneas', ...log.trim().split('\n').slice(-45)].join('\n'));
};
