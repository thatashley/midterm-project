// ===== 取得元素 =====
const scene = document.getElementById('scene');
const cable = document.getElementById('cable');
const tail = document.getElementById('tail');
const plug = document.getElementById('plug');
const plugInner = document.getElementById('plugInner');
const socket = document.getElementById('socket');
const fake = document.getElementById('fake');
const hint = document.getElementById('hint');
const phoneScreen = document.getElementById('phoneScreen');
const batteryFill = document.getElementById('batteryFill');
const batteryText = document.getElementById('batteryText');

// 遊戲階段：
// setup（設密碼）→ trace（摸線）→ plug（找插座）
//   → 插對：done（等解鎖）→ charging（充電中）→ full（充飽，可重玩）
//   → 插到 220V：fuse（火在燒）→ 從手機拔掉線就 saved（手機保住）／來不及就 dead（手機炸了）
let phase = 'setup';

function rand(min, max) { return min + Math.random() * (max - min); }
function randInt(min, max) { return Math.floor(rand(min, max + 1)); }
function clamp(v, min, max) { return Math.min(max, Math.max(min, v)); }
function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }

const cover = document.getElementById("cover");
const enterBtn = document.getElementById("enterBtn");

enterBtn.addEventListener('click', () => {
    cover.classList.add('hide');
})

// ================================================
// 第零部分：每次隨機產生一條線
// ================================================
// 做法：隨機挑幾個「經過點」，再用平滑曲線把它們串起來
function makeRandomPath() {
    const end = { x: rand(480, 700), y: rand(160, 420) };   // 線尾（插頭位置）

    const pts = [
        { x: 50, y: 390 },                          // 手機充電孔
        { x: rand(70, 110), y: rand(450, 475) },    // 先往下垂
    ];
    const k = 3;                                  // 中間隨機轉彎 3 次
    for (let i = 1; i <= k; i++) {
        const t = i / (k + 1);
        pts.push({
            x: 120 + (end.x - 120) * t + rand(-40, 40),
            y: rand(70, 470),
        });
    }
    pts.push(end);

    // 把點串成平滑曲線（Catmull-Rom 轉成 SVG 的 C 指令）
    const f = n => n.toFixed(1);
    let d = `M ${f(pts[0].x)} ${f(pts[0].y)}`;
    for (let i = 0; i < pts.length - 1; i++) {
        const p0 = pts[i - 1] || pts[i];
        const p1 = pts[i];
        const p2 = pts[i + 1];
        const p3 = pts[i + 2] || p2;
        const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 };
        const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 };
        d += ` C ${f(c1.x)} ${f(c1.y)}, ${f(c2.x)} ${f(c2.y)}, ${f(p2.x)} ${f(p2.y)}`;
    }
    return { d, end };
}

const route = makeRandomPath();
cable.setAttribute('d', route.d);


// ================================================
// 第一部分：從手機摸出充電線
// ================================================
const N = 80;                          // 把線切成 80 個段落
const len = cable.getTotalLength();
const points = [];
for (let i = 0; i <= N; i++) {
    points.push(cable.getPointAtLength(len * i / N));
}
let progress = 0;                      // 目前摸到第幾個點

// 用虛線技巧控制「線顯示多少」
cable.style.strokeDasharray = len;
function showCable() {
    cable.style.strokeDashoffset = len * (1 - progress / N);
}
showCable();

// 螢幕座標 → SVG 座標
function toSvg(e) {
    const p = scene.createSVGPoint();
    p.x = e.clientX;
    p.y = e.clientY;
    return p.matrixTransform(scene.getScreenCTM().inverse());
}

scene.addEventListener('mousemove', e => {
    if (phase !== 'trace') return;
    const m = toSvg(e);

    // 往前看 3 個點，滑太快也不會漏判
    for (let k = 1; k <= 3; k++) {
        const p = points[progress + k];
        if (p && dist(m, p) < 20) {
            progress += k;
            break;
        }
    }

    if (progress >= N) {                 // 摸到線尾 → 換找插座
        progress = N;
        showCable();
        startPlugPhase();
        return;
    }

    if (progress > 0 && dist(m, points[progress]) > 70) {
        progress = 0;                      // 摸丟了，線全部消失
        hint.textContent = 'You lost the cable! Do it again!';
    } else if (progress > 0) {
        hint.textContent = `You are touching it…（${Math.round(progress / N * 100)}%）`;
    }
    showCable();
});


// ================================================
// 第二部分：用方向鍵把插頭移到插座
// ================================================
const STEP = 40;                                         // 一格 = 一個插頭大小
const START = { x: route.end.x, y: route.end.y - 20 };   // 插頭起點（線尾上方）

// 畫面內所有合法格子的範圍（不碰手機、不出畫面）
const RANGE = {
    minX: Math.ceil((140 - START.x) / STEP),
    maxX: Math.floor((760 - START.x) / STEP),
    minY: Math.ceil((40 - START.y) / STEP),
    maxY: Math.floor((460 - START.y) / STEP),
};

// 真插座：從範圍內平均抽，離插頭至少 5 格
let TARGET, SOCKET;
do {
    TARGET = {
        x: randInt(RANGE.minX, RANGE.maxX),
        y: randInt(RANGE.minY, RANGE.maxY),
    };
    SOCKET = { x: START.x + TARGET.x * STEP, y: START.y + TARGET.y * STEP };
} while (Math.abs(TARGET.x) + Math.abs(TARGET.y) < 5);
socket.setAttribute('transform', `translate(${SOCKET.x} ${SOCKET.y})`);

// 陷阱插座：一定比真插座更靠近插頭，讓人先找到它
const realDist = Math.abs(TARGET.x) + Math.abs(TARGET.y);
function pickFake(strict) {
    for (let i = 0; i < 1000; i++) {
        const c = { x: randInt(RANGE.minX, RANGE.maxX), y: randInt(RANGE.minY, RANGE.maxY) };
        const d = Math.abs(c.x) + Math.abs(c.y);                          // 離插頭幾格
        const gap = Math.abs(c.x - TARGET.x) + Math.abs(c.y - TARGET.y);    // 離真插座幾格
        if (d >= 2 && gap >= 3 && (!strict || d < realDist)) return c;
    }
}
const FAKE = pickFake(true) || pickFake(false);
const FAKE_POS = { x: START.x + FAKE.x * STEP, y: START.y + FAKE.y * STEP };
fake.setAttribute('transform', `translate(${FAKE_POS.x} ${FAKE_POS.y})`);

// 插頭能移動的範圍（不出畫面）
const LIMIT = {
    minX: Math.ceil((40 - START.x) / STEP),
    maxX: Math.floor((760 - START.x) / STEP),
    minY: Math.ceil((40 - START.y) / STEP),
    maxY: Math.floor((460 - START.y) / STEP),
};

tail.setAttribute('x1', route.end.x);
tail.setAttribute('y1', route.end.y);

let g = { x: 0, y: 0 };                  // 插頭離起點幾格
let tries = 0;
let busy = false;                        // 彈開動畫進行中，不接受操作

const failTexts = [
    'FAILED!',
    'Do it again...',
    'What are you doing???',
    'Ohhh come on',
    'Are you still conscious?',
];

function renderPlug() {
    const px = START.x + g.x * STEP;
    const py = START.y + g.y * STEP;
    plug.setAttribute('transform', `translate(${px} ${py})`);

    // 線尾跟著插頭拉長
    tail.setAttribute('x2', px);
    tail.setAttribute('y2', py + 20);

    // 插頭越靠近插座，插座越看得到（真的假的都一樣）
    const d1 = Math.hypot(px - SOCKET.x, py - SOCKET.y);
    socket.style.opacity = Math.max(0.03, 1 - d1 / 180);
    const d2 = Math.hypot(px - FAKE_POS.x, py - FAKE_POS.y);
    fake.style.opacity = Math.max(0.03, 1 - d2 / 180);
}

function startPlugPhase() {
    phase = 'plug';
    plug.classList.remove('hidden');
    tail.classList.remove('hidden');
    g = { x: 0, y: 0 };
    renderPlug();
    hint.textContent = 'You found the plug! Use the arrow keys to find the socket, press Enter to plug it in.';
}

const MOVES = {
    ArrowUp: [0, -1],
    ArrowDown: [0, 1],
    ArrowLeft: [-1, 0],
    ArrowRight: [1, 0],
};

document.addEventListener('keydown', e => {
    if (MOVES[e.key]) e.preventDefault();          // 防止頁面捲動

    // 只有「手機炸了」「手機保住了」或「充飽了」才能按 R 重玩
    if ((phase === 'dead' || phase === 'saved' || phase === 'full') && e.key.toLowerCase() === 'r') {
        location.reload();                           // 會換一條新的線
        return;
    }
    if (phase !== 'plug' || busy) return;

    if (MOVES[e.key]) {
        const [dx, dy] = MOVES[e.key];
        g.x = clamp(g.x + dx, LIMIT.minX, LIMIT.maxX);
        g.y = clamp(g.y + dy, LIMIT.minY, LIMIT.maxY);
        renderPlug();
    }

    if (e.key === 'Enter') tryInsert();
});

function tryInsert() {
    tries++;
    if (g.x === TARGET.x && g.y === TARGET.y) {
        success();
        return;
    }
    if (g.x === FAKE.x && g.y === FAKE.y) {
        startFuse();
        return;
    }
    // 插錯 → 彈開，回到線尾重來
    busy = true;
    hint.textContent = failTexts[Math.floor(Math.random() * failTexts.length)];
    plugInner.classList.add('bounce');
    setTimeout(() => {
        plugInner.classList.remove('bounce');
        g = { x: 0, y: 0 };
        renderPlug();
        busy = false;
    }, 450);
}


// ================================================
// 第三部分：插成功，手機開始充電
// ================================================
function success() {
    phase = 'done';
    socket.style.opacity = 1;

    phoneScreen.classList.add('charging');
    batteryFill.setAttribute('width', 18);
    batteryFill.style.fill = '#43a047';
    batteryText.textContent = 'Charging...';
    batteryText.style.fill = '#43a047';

    hint.textContent = `You did it！You have tried ${tries} times`;
    ding();
    setTimeout(() => openLock('unlock'), 1500);   // 1.5 秒後要求解鎖
}

// 充電成功鈴聲
const sndCharge = new Audio('sounds/phone.mp3');
function ding() {
    sndCharge.play();
}

// 充電提示音（用程式合成，不需要音檔）
/*function ding() {
    const ctx = new AudioContext();
    [880, 1320].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.frequency.value = freq;
        osc.connect(gain).connect(ctx.destination);
        const t = ctx.currentTime + i * 0.15;
        gain.gain.setValueAtTime(0.3, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
        osc.start(t);
        osc.stop(t + 0.4);
    });
} 
*/

// ================================================
// 第四部分：插到 220V → 火沿著線燒回手機
// ================================================
const FUSE_TIME = 6000;    // 火從插座燒到手機要幾毫秒（越小越難）
// ----- 音效 -----
const sndCrackle = new Audio('sounds/crackle.mp3');
const sndBoom = new Audio('sounds/boom.mp3');
sndCrackle.loop = true;           // 很短，讓它一直重複，直到我們叫它停

function stopCrackle() {
    sndCrackle.pause();
    sndCrackle.currentTime = 0;     // 倒帶回開頭
}
const burntCable = document.getElementById('burntCable');
const fuseHead = document.getElementById('fuseHead');
const sparks = document.getElementById('sparks');
const SVG_NS = 'http://www.w3.org/2000/svg';

// 燒焦的線：跟充電線同一條路徑，只畫「從線尾往回」燒掉的那一段
burntCable.setAttribute('d', route.d);
let burntLen = 0;
function drawBurnt() {
    burntCable.style.strokeDasharray = `0 ${len - burntLen} ${burntLen} ${len}`;
}
drawBurnt();

let fuseRAF = null, fuseStart = 0, tailFrom = null, tailLen = 0;
let unplugged = false;   // 有沒有及時把線從手機拔掉

function startFuse() {
    phase = 'fuse';
    scene.classList.add('fuse');
    fake.style.opacity = 1;
    plug.classList.add('burnt');
    // 火的起點 = 插頭底部；先燒「拉出來那段」，再燒整條充電線
    tailFrom = { x: +tail.getAttribute('x2'), y: +tail.getAttribute('y2') };
    tailLen = Math.max(1, dist(tailFrom, route.end));
    fuseHead.classList.remove('hidden');
    hint.textContent = 'It is the 220V socket! Quickly unplug the wire with your phone,the fire has spread along the wire!';
    fuseStart = performance.now();
    sndCrackle.play();
    fuseRAF = requestAnimationFrame(fuseTick);
}

// 每一幀算火燒到哪裡
function fuseTick(now) {
    const t = Math.min(1, (now - fuseStart) / FUSE_TIME);   // 0 → 1
    const s = t * (tailLen + len);                          // 已經燒了多遠
    let p;
    if (s < tailLen) {
        const k = s / tailLen;
        p = {
            x: tailFrom.x + (route.end.x - tailFrom.x) * k,
            y: tailFrom.y + (route.end.y - tailFrom.y) * k,
        };
    } else {
        tail.classList.add('scorched');
        const b = s - tailLen;
        burntLen = Math.max(burntLen, b);
        drawBurnt();
        p = cable.getPointAtLength(Math.max(0, len - b));      // 從線尾往手機方向
    }

    fuseHead.setAttribute('cx', p.x);
    fuseHead.setAttribute('cy', p.y);
    spawnSparks(p.x, p.y, 4);
    if (Math.random() < 0.12) popText(p.x, p.y);            // 偶爾跳出「劈哩啪啦」

    if (t >= 1) {
        if (unplugged) fizzle();     // 線已經拔掉 → 火燒到線頭就熄了
        else explodePhone();         // 還插著 → 手機爆炸
        return;
    }
    fuseRAF = requestAnimationFrame(fuseTick);
}

// 點手機那端 → 把充電線從手機拔掉（火還是會繼續燒，但燒到線頭就熄了）
const PHONE_PORT = { x: 50, y: 384 };
scene.addEventListener('click', e => {
    if (phase !== 'fuse' || unplugged) return;
    if (dist(toSvg(e), PHONE_PORT) < 35) unplugFromPhone();
});

function unplugFromPhone() {
    unplugged = true;
    scene.classList.remove('fuse');
    document.getElementById('phone').classList.add('unplugged');
    popText(PHONE_PORT.x + 20, PHONE_PORT.y, 'Unplug it!');
    hint.textContent = 'Good Job! You successfully unpluged it.';
}

// 火燒到已經拔掉的線頭 → 熄掉，手機保住
function fizzle() {
    stopCrackle();
    phase = 'saved';
    fuseHead.classList.add('hidden');
    spawnSparks(PHONE_PORT.x, PHONE_PORT.y + 16, 15);
    popText(PHONE_PORT.x, PHONE_PORT.y + 10, '噗…');
    hint.textContent = 'That was close! You unplugged the cable in time, saving your phone... but the cable is burnt out. Press R to start over.';
}

function explodePhone() {
    stopCrackle();
    sndBoom.play();
    phase = 'dead';
    scene.classList.remove('fuse');
    fuseHead.classList.add('hidden');
    document.getElementById('flash').classList.add('on');
    document.getElementById('phone').classList.add('boom');
    spawnSparks(50, 320, 60, 3);
    popText(50, 290, '砰！');
    phoneScreen.classList.add('dead');
    batteryFill.setAttribute('width', 0);
    batteryText.textContent = '💀';
    hint.textContent = 'You failed to save your phone. Press R to play again.';
}

// ----- 火星粒子 -----
let particles = [];

function spawnSparks(x, y, n, power = 1) {
    for (let i = 0; i < n; i++) {
        const c = document.createElementNS(SVG_NS, 'circle');
        c.setAttribute('r', rand(1, 2.5) * Math.sqrt(power));
        c.setAttribute('fill', Math.random() < 0.5 ? '#ffd54f' : '#ff7043');
        c.setAttribute('transform', `translate(${x} ${y})`);   // 先放到正確位置，避免閃在左上角
        sparks.appendChild(c);
        particles.push({
            el: c, x, y,
            vx: rand(-2.5, 2.5) * power,
            vy: rand(-3.5, 1) * power,
            g: 0.15,                         // 重力，往下掉
            life: 1,
            decay: rand(0.03, 0.06),         // 消失速度
        });
    }
}

function popText(x, y, word) {
    const el = document.createElementNS(SVG_NS, 'text');
    el.setAttribute('class', 'pop');
    const tx = x + rand(-15, 15), ty = y - 10;
    el.setAttribute('transform', `translate(${tx} ${ty})`);
    sparks.appendChild(el);
    particles.push({ el, x: tx, y: ty, vx: 0, vy: -0.8, g: 0, life: 1, decay: 0.02 });
}

function updateParticles() {
    particles = particles.filter(p => {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += p.g;
        p.life -= p.decay;
        if (p.life <= 0) { p.el.remove(); return false; }
        p.el.setAttribute('transform', `translate(${p.x} ${p.y})`);
        p.el.setAttribute('opacity', p.life);
        return true;
    });
    requestAnimationFrame(updateParticles);
}
requestAnimationFrame(updateParticles);


// ================================================
// 第五部分：iPhone 風格密碼
// ================================================
const lock = document.getElementById('lock');
const lockTitle = document.getElementById('lockTitle');
const lockSub = document.getElementById('lockSub');
const dots = document.getElementById('dots');
const keypad = document.getElementById('keypad');

const LEN = 6;
let lockMode = 'set';   // set（設定）→ confirm（再輸入一次）；unlock（解鎖）
let entered = '';      // 目前輸入的數字
let firstCode = '';      // 第一次設定的密碼
let passcode = '';      // 確認後的密碼
let wrong = 0;       // 解鎖輸錯幾次

// 產生 6 個圓點
for (let i = 0; i < LEN; i++) dots.appendChild(document.createElement('span'));

// 產生數字鍵盤（跟 iPhone 一樣，數字下面有英文字母）
const KEYS = [
    ['1', ''], ['2', 'ABC'], ['3', 'DEF'],
    ['4', 'GHI'], ['5', 'JKL'], ['6', 'MNO'],
    ['7', 'PQRS'], ['8', 'TUV'], ['9', 'WXYZ'],
    ['', ''], ['0', ''], ['del', ''],
];
KEYS.forEach(([n, letters]) => {
    const b = document.createElement('button');
    b.className = 'key';
    if (n === '') {
        b.classList.add('blank');
    } else if (n === 'del') {
        b.classList.add('text');
        b.textContent = 'Delete';
        b.onclick = delDigit;
    } else {
        b.innerHTML = `<span class="num">${n}</span><span class="letters">${letters}</span>`;
        b.onclick = () => press(n);
    }
    keypad.appendChild(b);
});

function renderDots() {
    [...dots.children].forEach((s, i) => s.classList.toggle('filled', i < entered.length));
}

function press(n) {
    if (lock.classList.contains('hide') || entered.length >= LEN) return;
    entered += n;
    renderDots();
    if (entered.length === LEN) setTimeout(checkCode, 150);   // 停一下讓第 6 個點亮起來
}

function delDigit() {
    entered = entered.slice(0, -1);
    renderDots();
}

// 輸錯：圓點左右抖動並清空
function shake(msg) {
    lockSub.textContent = msg;
    dots.classList.add('shake');
    setTimeout(() => {
        dots.classList.remove('shake');
        entered = '';
        renderDots();
    }, 400);
}

function checkCode() {
    if (lockMode === 'set') {
        firstCode = entered;
        entered = '';
        renderDots();
        lockMode = 'confirm';
        lockTitle.textContent = 'Please enter your passcode again';
        lockSub.textContent = 'Confirm your new passcode';

    } else if (lockMode === 'confirm') {
        if (entered === firstCode) {
            passcode = entered;
            closeLock();
            phase = 'trace';                    // 密碼設好 → 開始摸線
        } else {
            lockMode = 'set';
            lockTitle.textContent = 'Set your passcode';
            shake('Wrong passcode, please try again');
        }

    } else if (lockMode === 'unlock') {
        if (entered === passcode) {
            startCharging(Date.now());          // 解鎖成功 → 開始充一小時
        } else {
            wrong++;
            shake(wrong >= 3 ? 'Even you forgot the passcode you set?' : 'Wrong passcode');
        }
    }
}

function openLock(mode) {
    lockMode = mode;
    entered = '';
    renderDots();
    if (mode === 'unlock') {
        lockTitle.textContent = 'Enter passcode';
        lockSub.textContent = 'Unlock to see how much battery has been charged.';
    }
    lock.classList.remove('hide');
}

function closeLock() {
    lock.classList.add('hide');
}

// 實體鍵盤也能輸入數字、Backspace 刪除
document.addEventListener('keydown', e => {
    if (lock.classList.contains('hide')) return;
    if (/^[0-9]$/.test(e.key)) press(e.key);
    if (e.key === 'Backspace') delDigit();
});


// ================================================
// 第六部分：充電一小時，充滿才能重玩
// ================================================
const CHARGE_MS = 60 * 60 * 1000;   // 一小時
const START_PCT = 2;

const chargeScreen = document.getElementById('chargeScreen');
const bigFill = document.getElementById('bigFill');
const chargePct = document.getElementById('chargePct');
const chargeLeft = document.getElementById('chargeLeft');
const chargeNote = document.getElementById('chargeNote');

let chargeStart = 0;
let chargeTimer = null;

// 把開始時間記在瀏覽器裡（重新整理也逃不掉）
function saveStart(t) { try { localStorage.setItem('chargeStart', t); } catch (e) { } }
function loadStart() { try { return Number(localStorage.getItem('chargeStart')) || 0; } catch (e) { return 0; } }
function clearStart() { try { localStorage.removeItem('chargeStart'); } catch (e) { } }

function startCharging(t) {
    phase = 'charging';
    chargeStart = t;
    saveStart(t);
    closeLock();
    chargeScreen.classList.remove('hide');
    tickCharge();
    chargeTimer = setInterval(tickCharge, 1000);   // 每秒更新一次
}

function tickCharge() {
    const elapsed = Date.now() - chargeStart;
    const k = Math.min(1, elapsed / CHARGE_MS);
    const pct = Math.floor(START_PCT + (100 - START_PCT) * k);

    bigFill.style.width = pct + '%';
    chargePct.textContent = pct + '%';

    const left = Math.max(0, CHARGE_MS - elapsed);
    const m = Math.floor(left / 60000);
    const s = Math.floor((left % 60000) / 1000);
    chargeLeft.textContent = ` ${m}:${String(s).padStart(2, '0')} until fully charged`;

    if (k >= 1) {
        clearInterval(chargeTimer);
        clearStart();
        phase = 'full';
        chargeLeft.textContent = 'It is fully charged!!!';
        chargeNote.textContent = 'Press R to play again';
    }
}

// 一打開網頁就檢查：上次還沒充完 → 直接回到充電畫面
const saved = loadStart();
if (saved && Date.now() - saved < CHARGE_MS) {
    startCharging(saved);
} else {
    clearStart();
}

