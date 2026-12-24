// tools/themes/<이름>/theme.css와 img/*.webp를 themes/<이름>.css 한 파일로 묶는다. 실행: node tools/build-themes.mjs
// 그림은 base64로 넣고, 다른 화면에 영향을 주지 않도록 모든 선택자 앞에 소환실 창(#cs_dialog)과 소환 연출(#cs_show)을 붙인다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url))), src = path.join(root, 'tools/themes');
const names = fs.readdirSync(src).filter(n => fs.existsSync(path.join(src, n, 'theme.css')));
const data = file => `url(data:image/webp;base64,${fs.readFileSync(file).toString('base64')})`;

/** 괄호 밖의 쉼표에서만 나눈다. */
function split(list) {
    const out = ['']; let depth = 0;
    for (const c of list) { depth += c === '(' ? 1 : c === ')' ? -1 : 0; if (c === ',' && !depth) out.push(''); else out[out.length - 1] += c; }
    return out.map(s => s.trim());
}
function scope(css) {
    let out = '', i = 0;
    while (i < css.length) {
        const open = css.indexOf('{', i);
        if (open < 0) break;
        const sel = css.slice(i, open).trim();
        let end = open + 1;
        for (let depth = 1; depth; end++) depth += css[end] === '{' ? 1 : css[end] === '}' ? -1 : 0;
        const body = css.slice(open + 1, end - 1).trim();
        out += sel.startsWith('@') ? `${sel} {\n${scope(body)}}\n` : `${split(sel).map(s => ':is(#cs_dialog, #cs_show) ' + s).join(', ')} { ${body} }\n`;
        i = end;
    }
    return out;
}

const previews = names.map(n => [n, path.join(src, n, 'preview.webp')]).filter(([, f]) => fs.existsSync(f)).map(([n, f]) => `.cs-thumb.is-${n} { background-image: ${data(f)}; }`).join('\n');
fs.mkdirSync(path.join(root, 'themes'), { recursive: true });
for (const n of names) {
    const css = fs.readFileSync(path.join(src, n, 'theme.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '') + previews, used = new Map();
    // 같은 그림을 여러 번 쓰면 변수 하나로 묶는다.
    const out = scope(css).replace(/url\(img\/([\w-]+)\.webp\)/g, (_, k) => { used.set(k, data(path.join(src, n, 'img', k + '.webp'))); return `var(--img-${k})`; });
    const file = path.join(root, 'themes', n + '.css');
    fs.writeFileSync(file, `/* tools/build-themes.mjs가 만든 파일. 고칠 때는 tools/themes/${n}/theme.css를 고친다. */\n#cs_dialog, #cs_show { ${[...used].map(([k, v]) => `--img-${k}: ${v};`).join(' ')} }\n${out}`);
    console.log(n, Math.round(fs.statSync(file).size / 1024) + 'KB');
    for (const f of fs.readdirSync(path.join(src, n, 'img'))) if (!used.has(f.replace('.webp', ''))) console.log('  쓰지 않는 그림:', f);
}
