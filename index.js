// 칼데아 소환실 (SillyTavern third-party extension)
import { CLASS, REGULAR, candidates, label, newState, readMasters, resolve, resultPrompt, rosterPrompt, undo } from './core.js';

const KEY = 'chaldea_summon';
const ctx = () => SillyTavern.getContext();
let servants = [], byNo = new Map(), dialog;

const card = () => { const c = ctx(); return c.groupId ? null : c.characters?.[c.characterId]; };
const masters = () => readMasters(card()?.data?.extensions?.[KEY]);
const labelOf = id => (masters().find(m => m.id === id) ?? masters()[0]).label;

/** 전용 카드에서만 동작한다: 카드 extensions.chaldea_summon이 있거나 이름이 칼데아/カルデア */
function isActive() {
    const ch = card();
    return !!ch && (!!ch.data?.extensions?.[KEY] || /^(칼데아|カルデア)$/.test(ch.name || ''));
}
const read = () => ctx().chatMetadata?.[KEY] ?? newState();
async function write(st) {
    ctx().chatMetadata[KEY] = st;
    await ctx().saveMetadata();
    sync();
    render();
}

function sync() {
    const c = ctx(), on = isActive(), st = on ? read() : newState();
    // position 1 = 채팅 안. 결과 프롬프트는 scan을 켜서 그 서번트의 로어북 항목도 함께 불러온다.
    c.setExtensionPrompt(KEY + '_roster', on ? rosterPrompt(st, byNo, masters(), c.name1) : '', 1, 4, false, 0);
    c.setExtensionPrompt(KEY + '_result', on ? resultPrompt(st, byNo, masters(), c.name1) : '', 1, 0, true, 0);
    document.getElementById('cs_menu')?.classList.toggle('cs-hidden', !on);
}

async function onMessageSent(id) {
    if (!isActive()) return;
    const st = structuredClone(read());
    if (!st.pending) {
        if (st.last) { st.last = null; await write(st); }
        return;
    }
    const s = resolve(st, servants, masters(), Number(id));
    if (!s) return void toastr.warning('조건에 맞는 서번트가 없어 소환하지 않았습니다. 소환 조건을 바꿔 주세요.');
    await write(st);
    toastr.success(`${label(s)} · ${CLASS[s.cls][0]}`, '소환에 응답했습니다');
}

// ---------- 화면 ----------
const $id = id => dialog.querySelector('#' + id);
const opt = (v, t) => new Option(t, v);
const findServant = text => {
    const n = Number(String(text).match(/^#?(\d+)/)?.[1]);
    return byNo.get(n) ?? servants.find(s => s.ja === text.trim() || s.ko === text.trim());
};

function build() {
    dialog = document.createElement('dialog');
    dialog.id = 'cs_dialog';
    dialog.innerHTML = `
<header><h3>칼데아 소환실</h3><button type="button" id="cs_close" class="menu_button" aria-label="닫기">닫기</button></header>
<section>
  <label>소환하는 마스터<select id="cs_master" class="text_pole"></select></label>
  <label>소환 방식<select id="cs_method" class="text_pole"><option value="none">촉매 없음 (인연)</option><option value="class">클래스 지정</option><option value="catalyst">촉매로 서번트 지정</option></select></label>
  <label id="cs_cls_row">클래스<select id="cs_cls" class="text_pole"></select></label>
  <label id="cs_no_row">서번트<input id="cs_no" class="text_pole" list="cs_list" placeholder="이름으로 찾기"></label>
  <label class="cs-check" id="cs_extra_row"><input type="checkbox" id="cs_extra" checked>엑스트라 클래스 포함</label>
  <label class="cs-check" id="cs_fun_row"><input type="checkbox" id="cs_fun">수영복·이벤트 버전 포함</label>
  <p id="cs_status" role="status"></p>
  <div class="cs-actions"><button type="button" id="cs_arm" class="menu_button">소환 준비</button><button type="button" id="cs_undo" class="menu_button">마지막 소환 취소</button></div>
</section>
<section>
  <h4>계약한 서번트</h4>
  <ul id="cs_contracts"></ul>
  <label>소환 없이 직접 추가<input id="cs_add_no" class="text_pole" list="cs_list" placeholder="이름으로 찾기"></label>
  <label>계약할 마스터<select id="cs_add_master" class="text_pole"></select></label>
  <div class="cs-actions"><button type="button" id="cs_add" class="menu_button">계약 목록에 추가</button></div>
</section>
<datalist id="cs_list"></datalist>`;
    document.body.append(dialog);
    for (const [k, [ko]] of Object.entries(CLASS)) $id('cs_cls').append(opt(k, REGULAR.includes(k) ? ko : ko + ' (엑스트라)'));
    $id('cs_list').append(...servants.map(s => { const o = document.createElement('option'); o.value = `#${s.no} ${label(s)} · ${CLASS[s.cls][0]}`; return o; }));

    $id('cs_close').onclick = () => dialog.close();
    dialog.onclick = e => { if (e.target === dialog) dialog.close(); };
    $id('cs_method').onchange = rows;
    $id('cs_arm').onclick = arm;
    $id('cs_undo').onclick = async () => {
        const st = structuredClone(read());
        if (!undo(st)) return toastr.info('취소할 소환이 없습니다.');
        await write(st);
        toastr.success('마지막 소환을 취소했습니다. 채팅의 소환 장면은 직접 지워 주세요.');
    };
    $id('cs_add').onclick = async () => {
        const s = findServant($id('cs_add_no').value);
        if (!s) return toastr.warning('목록에서 서번트를 골라 주세요.');
        const st = structuredClone(read());
        if (st.contracts.some(c => c.no === s.no && !c.left)) return toastr.info('이미 계약한 서번트입니다.');
        st.contracts.push({ no: s.no, master: $id('cs_add_master').value, at: null, left: false });
        $id('cs_add_no').value = '';
        await write(st);
    };
    rows();
}

function fillMasters() {
    for (const id of ['cs_master', 'cs_add_master']) $id(id).replaceChildren(...masters().map(m => opt(m.id, m.label)));
}

function rows() {
    const m = $id('cs_method').value;
    $id('cs_cls_row').hidden = m !== 'class';
    $id('cs_no_row').hidden = m !== 'catalyst';
    $id('cs_extra_row').hidden = m !== 'none';
    $id('cs_fun_row').hidden = m === 'catalyst';
}

async function arm() {
    const st = structuredClone(read());
    if (st.pending) { st.pending = null; return write(st); }
    const o = { master: $id('cs_master').value, method: $id('cs_method').value, cls: $id('cs_cls').value, extra: $id('cs_extra').checked, fun: $id('cs_fun').checked };
    if (o.method === 'catalyst') {
        const s = findServant($id('cs_no').value);
        if (!s) return toastr.warning('목록에서 서번트를 골라 주세요.');
        o.no = s.no;
    }
    if (!candidates(servants, st, o).length) return toastr.warning('조건에 맞는 서번트가 없습니다. 이미 계약했는지 확인해 주세요.');
    st.pending = o;
    await write(st);
    dialog.close();
    toastr.info('다음에 보내는 메시지가 소환 영창이 됩니다.', '소환 준비 완료');
}

function render() {
    if (!dialog) return;
    const st = read(), p = st.pending;
    $id('cs_status').textContent = p ? `${labelOf(p.master)} 소환 대기 중. 다음 메시지가 영창이 됩니다.` : st.last ? `방금 소환: ${label(byNo.get(st.last.no))}` : '준비한 뒤 채팅에 영창이나 행동을 쓰면 소환됩니다.';
    $id('cs_arm').textContent = p ? '소환 준비 취소' : '소환 준비';
    $id('cs_undo').disabled = !st.last;
    const list = st.contracts.filter(c => !c.left);
    $id('cs_contracts').replaceChildren(...(list.length ? list.map(c => {
        const li = document.createElement('li'), s = byNo.get(c.no), b = document.createElement('button');
        const name = document.createElement('span');
        name.textContent = `${label(s)} · ${s ? CLASS[s.cls][0] : '?'} · ${labelOf(c.master)}`;
        b.type = 'button'; b.className = 'menu_button'; b.textContent = '계약 해제';
        b.onclick = async () => {
            if (!confirm(`${label(s)}의 계약을 해제할까요?`)) return;
            const next = structuredClone(read()), hit = next.contracts.find(x => x.no === c.no && !x.left);
            if (hit) hit.left = true;
            if (next.last?.no === c.no) next.last = null;
            await write(next);
        };
        li.append(name, b);
        return li;
    }) : [Object.assign(document.createElement('li'), { textContent: '아직 계약한 서번트가 없습니다.' })]));
}

function addMenu() {
    const item = document.createElement('div');
    item.id = 'cs_menu';
    item.className = 'list-group-item flex-container flexGap5 interactable cs-hidden';
    item.tabIndex = 0;
    item.innerHTML = '<div class="fa-solid fa-khanda extensionsMenuExtensionButton"></div><span>칼데아 소환실</span>';
    item.onclick = () => { if (!isActive()) return; render(); dialog.showModal(); };
    document.getElementById('extensionsMenu')?.append(item);
}

jQuery(async () => {
    try {
        const r = await fetch(new URL('./servants.json', import.meta.url));
        if (!r.ok) throw new Error('HTTP ' + r.status);
        servants = await r.json();
    } catch (e) { return void toastr.error('서번트 목록을 읽지 못했습니다: ' + e.message, '칼데아 소환'); }
    byNo = new Map(servants.map(s => [s.no, s]));
    build();
    addMenu();
    const { eventSource, eventTypes } = ctx();
    eventSource.on(eventTypes.CHAT_CHANGED, () => { fillMasters(); sync(); render(); });
    eventSource.on(eventTypes.MESSAGE_SENT, onMessageSent);
    fillMasters();
    sync();
    render();
});
