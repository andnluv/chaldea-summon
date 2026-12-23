// 서번트 목록 갱신용. 사용: node tools/build-servants.mjs <nice_servant_lore.json 또는 nice_servant.json> <KR basic_servant.json>
// 원본: https://api.atlasacademy.io/export/JP/nice_servant_lore.json , https://api.atlasacademy.io/export/KR/basic_servant.json
import fs from 'node:fs';
const [, , jpPath, krPath] = process.argv;
const jp = JSON.parse(fs.readFileSync(jpPath, 'utf8'));
const ko = new Map(JSON.parse(fs.readFileSync(krPath, 'utf8')).map(s => [s.id, s.name]));
const CLASSES = ['saber', 'archer', 'lancer', 'rider', 'caster', 'assassin', 'berserker', 'ruler', 'avenger', 'alterEgo', 'moonCancer', 'foreigner', 'pretender'];
// 칼데아 직원이거나 정체가 이야기의 비밀인 인물은 소환 대상에서 뺀다.
const STAFF = /^(マシュ・キリエライト|ソロモン|レオナルド・ダ・ヴィンチ|Ｕ－オルガマリー)$/;
const out = jp.filter(s => s.type === 'normal' && s.collectionNo > 0 && CLASSES.includes(s.className) && !STAFF.test(s.name)).map(s => {
    const t = s.traits.map(x => x.name);
    const np = s.noblePhantasms.at(-1);
    const st = s.profile?.stats;
    return {
        no: s.collectionNo, ja: s.name, ko: ko.get(s.id) ?? null, cls: s.className, r: s.rarity, g: s.gender,
        al: [['Lawful', 'Neutral', 'Chaotic'].find(a => t.includes('alignment' + a)) ?? null, ['Good', 'Balanced', 'Evil', 'Mad', 'Summer', 'Bride'].find(a => t.includes('alignment' + a)) ?? null],
        fun: t.includes('summerModeServant') || t.includes('alignmentSummer') || /サンタ|ハロウィン|水着/.test(s.name),
        st: st ? ['strength', 'endurance', 'agility', 'magic', 'luck', 'np'].map(k => st[k] ?? '-') : null,
        np: np ? [np.name, np.ruby && np.ruby !== '-' ? np.ruby : '', np.rank, np.type] : null,
    };
}).sort((a, b) => a.no - b.no);
fs.writeFileSync(new URL('../servants.json', import.meta.url), '[\n' + out.map(x => JSON.stringify(x)).join(',\n') + '\n]\n');
console.log(out.length, '기 /', out.filter(s => s.ko).length, '한글명 /', out.filter(s => s.st).length, '패러미터');
