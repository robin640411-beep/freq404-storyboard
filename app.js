'use strict';
const DATA = window.REVIEW_DATA;
const EPISODES = DATA.episodes || [DATA];
let currentEpIdx = DATA.default_episode_index || 0;
const urlParams = new URLSearchParams(window.location.search);
if (urlParams.get('ep')) {
  const foundIdx = EPISODES.findIndex(e => e.act === urlParams.get('ep'));
  if (foundIdx >= 0) currentEpIdx = foundIdx;
}
let CUR_EP = EPISODES[currentEpIdx];
let shots = CUR_EP.shots;

const el = id => document.getElementById(id);
const make = (tag, text, cls) => {
  const n = document.createElement(tag);
  if (text !== undefined && text !== null) n.textContent = text;
  if (cls) n.className = cls;
  return n;
};
const fmtTime = s => String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(Math.floor(s % 60)).padStart(2, '0');

let position = 0;
let selected = 0;
let playing = false;
let activeTab = 'prompt';
let prevTick = 0;
let raf = 0;
let currentFrameSrc = '';

async function copyText(text, btn, defaultLabel) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = make('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.append(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
  if (btn) {
    btn.textContent = '✓ 已複製';
    setTimeout(() => { btn.textContent = defaultLabel; }, 1400);
  }
}

function openLightbox(item) {
  pause();
  const cleanUrl = item.src.split('?')[0];
  el('dlgImg').src = item.src;
  el('dlgImg').alt = item.label;
  el('dlgCaption').textContent = item.label + (item.flow_tag ? `（${item.flow_tag}）` : '');
  const dlBtn = el('dlgDownload');
  dlBtn.href = cleanUrl;
  dlBtn.download = item.download_name || cleanUrl.split('/').pop();
  const rawBtn = el('dlgOpenRaw');
  rawBtn.href = cleanUrl;
  el('lightbox').showModal();
}
el('dlgClose').onclick = () => el('lightbox').close();
el('lightbox').onclick = e => { if (e.target === el('lightbox')) el('lightbox').close(); };

function makeAssetCard(item) {
  const fig = make('figure', null, 'asset-card');
  const btn = make('button', null, 'thumb-btn');
  const img = new Image();
  img.loading = 'lazy';
  img.src = item.src;
  img.alt = item.label;
  if (item.ratio === '3:4') img.className = 'ratio-3-4';
  if (item.ratio === '1:1') img.className = 'ratio-1-1';
  btn.append(img);
  btn.onclick = () => openLightbox(item);

  const cap = make('figcaption');
  if (item.flow_tag) {
    const chip = make('button', item.flow_tag, 'tag-chip');
    chip.title = '點擊複製 Flow @標籤';
    chip.onclick = () => copyText(item.flow_tag, chip, item.flow_tag);
    cap.append(chip);
  }
  cap.append(make('b', item.label));

  const row = make('div', null, 'meta-row');
  row.append(make('span', item.sublabel || item.id));
  if (!item.is_placeholder) {
    const cleanUrl = item.src.split('?')[0];
    const dl = make('a', '下載', 'dl-link');
    dl.href = cleanUrl;
    dl.download = item.download_name || cleanUrl.split('/').pop();
    row.append(dl);
  }
  cap.append(row);
  fig.append(btn, cap);
  return fig;
}

function renderPanel() {
  const s = shots[selected];
  const root = el('details');
  root.replaceChildren();
  document.querySelectorAll('[data-tab]').forEach(b => {
    b.setAttribute('aria-selected', String(b.dataset.tab === activeTab));
  });

  if (activeTab === 'assets') {
    const modeDesc = make('p', null, 'hint');
    modeDesc.textContent = s.flow_mode === 'ingredients'
      ? '點擊圖片可放大或長按儲存；點綠底 @標籤 可直接複製名稱貼入 Google Flow：'
      : 'Frames 模式：請下載下方首幀（與尾幀）上傳至 Google Flow 首尾幀槽位：';
    root.append(modeDesc);

    const grid = make('div', null, 'asset-grid');
    s.bound_assets.forEach(a => grid.append(makeAssetCard(a)));
    root.append(grid);
  } else {
    root.append(make('div', s.prompt, 'prompt-box'));

    const six = make('div', null, 'six-grid');
    const items = [
      ['Context 情境場域', s.context_zh || s.opening_shot_state_zh],
      ['Action 因果微動作', s.action_zh || s.actor_action_and_expression_zh],
      ['Camera Angle 運鏡景深', s.camera_angle_zh || s.camera_movement_zh],
      ['Lighting 動態光影', s.lighting_zh || ''],
      ['Characters 角色姿態', s.characters_zh || ''],
      ['Audio 環境收音', s.audio_zh || s.ambient_and_foley_sfx_zh],
      ['Dialog 現場台詞', s.dialog_zh || ''],
      ['Corner Bubble 角落泡泡', s.messages.length ? (`${s.corner}（共 ${s.messages.length} 則）`) : '']
    ];
    items.forEach(([k, v]) => {
      if (!v) return;
      const row = make('div', null, 'six-item');
      row.style.whiteSpace = 'pre-line';
      row.append(make('b', k + '：'), document.createTextNode(v));
      six.append(row);
    });
    root.append(six);
  }
}

function selectShot(i) {
  selected = Math.max(0, Math.min(shots.length - 1, i));
  const s = shots[selected];

  document.querySelectorAll('.shotbtn').forEach((b, idx) => {
    b.setAttribute('aria-current', String(idx === selected));
  });
  document.querySelectorAll('.m-pill').forEach((p, idx) => {
    const active = idx === selected;
    p.setAttribute('aria-current', String(active));
    if (active) {
      p.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  });
  if (el('mobileShotSelect')) el('mobileShotSelect').value = String(selected);

  el('shotno').textContent = `SHOT ${s.id} / ${shots.length}`;
  el('shotlabel').textContent = `鏡 ${s.id}`;
  el('shotmode').textContent = s.flow_mode === 'ingredients' ? 'Ingredients 多圖參考' : `Frames 首尾幀 (${s.flow_mode})`;
  el('length').textContent = `${s.sec} 秒`;
  el('name').textContent = s.title;
  el('connection').textContent = s.connection;

  const qLabel = `📋 複製鏡 ${s.id} Flow 提示詞`;
  const qBtn = el('quickCopyPromptBtn');
  qBtn.textContent = qLabel;
  qBtn.onclick = () => copyText(s.prompt, qBtn, qLabel);

  const topBtn = el('topCopyShotBtn');
  if (topBtn) {
    const tLabel = `📋 複製鏡 ${s.id} 提示詞`;
    topBtn.textContent = tLabel;
    topBtn.onclick = () => copyText(s.prompt, topBtn, tLabel);
  }
  const mCopy = el('mCopyBtn');
  if (mCopy) {
    const mLabel = `📋 鏡${s.id}`;
    mCopy.textContent = mLabel;
    mCopy.onclick = () => copyText(s.prompt, mCopy, mLabel);
  }

  const strip = el('ingStrip');
  strip.replaceChildren();
  if (s.flow_mode === 'ingredients') {
    s.actor_chips.forEach(ch => {
      const chip = make('div', null, 'ing-chip');
      if (ch.avatar) {
        const im = new Image();
        im.src = ch.avatar;
        im.alt = ch.name;
        chip.append(im);
      }
      chip.append(document.createTextNode(ch.name));
      strip.append(chip);
    });
  }
  renderPanel();
}

function drawViewer() {
  let idx = 0;
  for (let i = 0; i < shots.length; i++) {
    if (position >= shots[i].start) idx = i;
  }
  if (idx !== selected) selectShot(idx);
  const s = shots[selected];
  const local = Math.max(0, position - s.start);
  const isSecondHalf = s.preview_end && s.preview_end !== s.preview_start && local >= (s.sec * 0.55);
  const targetSrc = isSecondHalf ? s.preview_end : s.preview_start;
  const phaseLabel = s.flow_mode === 'ingredients' ? '舞台預演' : (isSecondHalf ? '尾幀' : '首幀');

  if (currentFrameSrc !== targetSrc) {
    el('screenImage').src = targetSrc;
    currentFrameSrc = targetSrc;
  }
  el('framephase').textContent = `${phaseLabel} ${local.toFixed(1)}s / ${s.sec}s`;
  el('at').textContent = fmtTime(position);
  el('seek').value = position;

  const box = el('chatbox');
  const activeMsgs = el('chatenabled').checked
    ? s.messages.filter(m => local >= m.at && local <= m.until)
    : [];
  box.className = 'chatstack ' + (s.corner.includes('左') ? 'left' : 'right') + ' ' + (s.corner.includes('上') ? 'top' : 'bottom');
  box.replaceChildren();
  if (activeMsgs.length > 0) {
    const m = activeMsgs[activeMsgs.length - 1];
    const b = make('div', null, 'bubble');
    if (m.avatar) {
      const av = new Image();
      av.src = m.avatar;
      av.className = 'av';
      av.alt = m.name;
      b.append(av);
    }
    const txtWrap = make('div');
    txtWrap.append(make('div', m.name, 'who'), document.createTextNode(m.text));
    b.append(txtWrap);
    box.append(b);
  }
}

function pause() {
  playing = false;
  cancelAnimationFrame(raf);
  el('play').textContent = position >= CUR_EP.duration ? '↻ 重播' : '▶ 播放整幕';
}
function tick(now) {
  if (!playing) return;
  position = Math.min(CUR_EP.duration, position + (now - prevTick) / 1000);
  prevTick = now;
  drawViewer();
  if (position >= CUR_EP.duration) { pause(); return; }
  raf = requestAnimationFrame(tick);
}
function seekTo(val) {
  position = Math.max(0, Math.min(CUR_EP.duration, val));
  prevTick = performance.now();
  drawViewer();
}

el('play').onclick = () => {
  if (playing) { pause(); return; }
  if (position >= CUR_EP.duration) seekTo(0);
  playing = true;
  prevTick = performance.now();
  el('play').textContent = 'Ⅱ 暫停';
  raf = requestAnimationFrame(tick);
};
el('seek').oninput = e => seekTo(parseFloat(e.target.value));
el('prev').onclick = () => seekTo(shots[Math.max(0, selected - 1)].start);
el('next').onclick = () => seekTo(shots[Math.min(shots.length - 1, selected + 1)].start);
el('mPrev').onclick = () => { pause(); seekTo(shots[Math.max(0, selected - 1)].start); };
el('mNext').onclick = () => { pause(); seekTo(shots[Math.min(shots.length - 1, selected + 1)].start); };
el('mobileShotSelect').onchange = e => { pause(); seekTo(shots[parseInt(e.target.value, 10)].start); };

el('togglePreviewBtn').onclick = () => {
  const v = el('viewerBox');
  const collapsed = v.classList.toggle('collapsed');
  if (collapsed) pause();
  el('togglePreviewBtn').textContent = collapsed ? '展開預演 ▼' : '收合預演 ▲';
};

el('chatenabled').onchange = drawViewer;
document.querySelectorAll('[data-tab]').forEach(b => {
  b.onclick = () => { activeTab = b.dataset.tab; renderPanel(); };
});
if (el('copySunoBtn')) {
  el('copySunoBtn').onclick = () => copyText(CUR_EP.suno_bgm_prompt_en, el('copySunoBtn'), '複製 Suno 配樂提示詞');
}

function loadEpisode(epIdx) {
  pause();
  currentEpIdx = epIdx;
  CUR_EP = EPISODES[currentEpIdx];
  shots = CUR_EP.shots;
  position = 0;
  selected = 0;
  currentFrameSrc = '';

  document.querySelectorAll('.ep-tab').forEach((btn, idx) => {
    btn.setAttribute('aria-selected', String(idx === currentEpIdx));
  });

  if (el('heroKicker')) el('heroKicker').textContent = `神木高中百物語　／　${CUR_EP.project_id.toUpperCase()}`;
  if (el('heroTitle')) {
    el('heroTitle').replaceChildren(document.createTextNode(CUR_EP.film_title_zh), make('span', '。'));
  }
  if (el('heroActLabel')) el('heroActLabel').textContent = CUR_EP.act_label_zh;
  if (el('deskHeading')) el('deskHeading').textContent = `${CUR_EP.act_label_zh}・逐鏡檢視`;
  if (el('downloadPromptsLink')) {
    el('downloadPromptsLink').href = CUR_EP.prompts_file || 'prompts.txt';
    el('downloadPromptsLink').download = `${CUR_EP.project_id}-${CUR_EP.act}-prompts.txt`;
  }
  if (el('musicDirText')) el('musicDirText').textContent = CUR_EP.music_direction_zh || '';
  if (el('sunoPromptBox')) el('sunoPromptBox').textContent = CUR_EP.suno_bgm_prompt_en || '';

  el('seek').max = CUR_EP.duration;
  el('stats').textContent = `${shots.length} 鏡 · ${fmtTime(CUR_EP.duration)} · 直式 ${CUR_EP.aspect_ratio || '9:16'}`;
  el('count').textContent = `${shots.length} 鏡`;
  el('duration').textContent = ` / ${fmtTime(CUR_EP.duration)}`;

  const shotListEl = el('shotlist');
  const mSelect = el('mobileShotSelect');
  const mPills = el('mobilePills');
  shotListEl.replaceChildren();
  mSelect.replaceChildren();
  mPills.replaceChildren();

  shots.forEach((s, i) => {
    const b = make('button', null, 'shotbtn');
    const info = make('span');
    info.append(make('strong', s.title), make('small', `${fmtTime(s.start)} · ${s.sec}s`));
    const badge = make('span', s.flow_mode === 'ingredients' ? 'ING' : 'FRM', 'mode-pill');
    b.append(make('span', s.id, 'num'), info, badge);
    b.onclick = () => { pause(); seekTo(s.start); };
    shotListEl.append(b);

    const opt = make('option', `鏡 ${s.id} (${s.sec}s)｜${s.title}`);
    opt.value = String(i);
    mSelect.append(opt);

    const pill = make('button', `鏡 ${s.id}`, 'm-pill');
    pill.onclick = () => { pause(); seekTo(s.start); };
    mPills.append(pill);
  });

  const masterFrames = el('masterFrames');
  if (masterFrames) {
    masterFrames.replaceChildren();
    (CUR_EP.master_frames || []).forEach(item => masterFrames.append(makeAssetCard(item)));
  }

  selectShot(0);
  drawViewer();
}

const epSwitcher = el('epSwitcher');
if (epSwitcher && EPISODES.length > 1) {
  EPISODES.forEach((ep, idx) => {
    const btn = make('button', ep.switcher_label || `${ep.film_title_zh} (${ep.shots.length}鏡)`, 'ep-tab');
    btn.setAttribute('aria-selected', String(idx === currentEpIdx));
    btn.onclick = () => {
      const u = new URL(window.location.href);
      u.searchParams.set('ep', ep.act);
      window.history.replaceState({}, '', u);
      loadEpisode(idx);
    };
    epSwitcher.append(btn);
  });
}

// 角色母版圖與 Google Flow 角色資訊／語音速查卡
const masterChars = el('masterChars');
DATA.master_characters.forEach(item => masterChars.append(makeAssetCard(item)));

const charGuides = el('charGuides');
(DATA.character_profiles || []).forEach(cp => {
  const card = make('div', null, 'char-guide-card');
  const h4 = make('h4', `${cp.name}（${cp.tag}）`);
  const tagBtn = make('button', '複製角色資訊', 'mini-copy');
  tagBtn.onclick = () => copyText(cp.char_info, tagBtn, '複製角色資訊');
  h4.append(tagBtn);

  const pInfo = make('p', cp.char_info);
  pInfo.style.margin = '6px 0 8px';

  const vRow = make('div');
  vRow.style.borderTop = '1px dashed #ccd4c9';
  vRow.style.paddingTop = '8px';
  const vHead = make('div');
  vHead.style.display = 'flex';
  vHead.style.justifyContent = 'space-between';
  vHead.style.alignItems = 'center';
  vHead.append(make('b', `推薦語音：${cp.voice_preset}`));
  const vBtn = make('button', '複製語音風格', 'mini-copy');
  vBtn.onclick = () => copyText(cp.voice_style, vBtn, '複製語音風格');
  vHead.append(vBtn);
  const vTxt = make('p', cp.voice_style);
  vTxt.style.margin = '4px 0 0';
  vTxt.style.color = '#4a5d52';
  vRow.append(vHead, vTxt);

  card.append(h4, pInfo, vRow);
  charGuides.append(card);
});

// 全部 9:16 無人空景與道具原圖總覽
const masterScenes = el('masterScenes');
DATA.master_scenes.forEach(item => masterScenes.append(makeAssetCard(item)));

const masterProps = el('masterProps');
if (DATA.master_props && DATA.master_props.length) {
  DATA.master_props.forEach(item => masterProps.append(makeAssetCard(item)));
}

loadEpisode(currentEpIdx);
