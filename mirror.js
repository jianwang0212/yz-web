// Translate leaves in place. Keep audio, video, and the Bilibili frame mounted.
function initMirrorLanguage() {
    const copy = [...document.querySelectorAll('[data-mirror-en]')].map(node =>
        ({ node, zh: node.textContent, en: node.dataset.mirrorEn })
    );

    // Credit roles in the original release use a consistent “English / 中文” format.
    document.querySelectorAll('.participant-card > span, .mirror-credits dt, .mirror-credits .musician-list span').forEach(node => {
        const [en, zh] = node.textContent.split(' / ');
        if (zh) copy.push({ node, zh, en });
    });

    const labels = [...document.querySelectorAll('[data-mirror-zh-label]')].map(node => {
        const attr = node.hasAttribute('alt') ? 'alt' : 'aria-label';
        return { node, attr, zh: node.dataset.mirrorZhLabel, en: node.getAttribute(attr) };
    });

    function translate(preference) {
        const lang = window.ziPageSupportsEnglish === false || preference !== 'en' ? 'zh' : 'en';
        const locale = lang === 'zh' ? 'zh-CN' : 'en';
        if (document.documentElement.lang !== locale) document.documentElement.lang = locale;
        for (const item of copy) {
            if (item.node.textContent !== item[lang]) item.node.textContent = item[lang];
        }
        for (const item of labels) {
            if (item.node.getAttribute(item.attr) !== item[lang]) item.node.setAttribute(item.attr, item[lang]);
        }
    }

    translate(localStorage.getItem('language'));
    // The global nav also supports changing the root language directly.
    new MutationObserver(() => translate(document.documentElement.lang)).observe(document.documentElement, {
        attributes: true, attributeFilter: ['lang']
    });
    window.addEventListener('recordlanguage', event => translate(event.detail));
    window.addEventListener('site-language-change', event => translate(event.detail?.language || localStorage.getItem('language')));
}
initMirrorLanguage();

const mirrorAudio = document.getElementById('mirror-audio-player');
const mirrorCanvas = document.getElementById('mirror-visualizer');

if (mirrorAudio && mirrorCanvas) {
    const ctx = mirrorCanvas.getContext('2d');
    const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
    let audioContext;
    let analyser;
    let source;
    let dataArray;
    let animationFrame;
    let idleDrawTime = 0;
    let isCanvasVisible = true;
    let seeded = 0;

    const palette = ['#778b83', '#a98c81', '#b5a27c', '#6f7d83'];

    function resizeCanvas() {
        const ratio = window.devicePixelRatio || 1;
        const rect = mirrorCanvas.getBoundingClientRect();
        mirrorCanvas.width = Math.max(1, Math.floor(rect.width * ratio));
        mirrorCanvas.height = Math.max(1, Math.floor(rect.height * ratio));
    }

    function drawIdle() {
        const width = mirrorCanvas.width;
        const height = mirrorCanvas.height;
        ctx.clearRect(0, 0, width, height);
        for (let i = 0; i < 76; i += 1) {
            const x = (i / 75) * width;
            const base = Math.sin(i * 0.42 + seeded) * 0.34 + Math.cos(i * 0.17) * 0.18;
            const barHeight = (0.24 + Math.abs(base)) * height * 0.6;
            ctx.fillStyle = palette[i % palette.length];
            ctx.globalAlpha = 0.28;
            ctx.fillRect(x, (height - barHeight) / 2, Math.max(2, width / 128), barHeight);
        }
        seeded += 0.012;
        ctx.globalAlpha = 1;
    }

    function drawActive() {
        if (!analyser || !dataArray) return;
        analyser.getByteFrequencyData(dataArray);
        const width = mirrorCanvas.width;
        const height = mirrorCanvas.height;
        const bars = 88;
        const step = Math.floor(dataArray.length / bars);
        const barWidth = width / bars;

        ctx.clearRect(0, 0, width, height);
        for (let i = 0; i < bars; i += 1) {
            const value = dataArray[i * step] / 255;
            const eased = Math.pow(value, 0.82);
            const barHeight = Math.max(3, eased * height * 0.84);
            ctx.fillStyle = palette[i % palette.length];
            ctx.globalAlpha = 0.34 + eased * 0.54;
            ctx.fillRect(i * barWidth, (height - barHeight) / 2, Math.max(2, barWidth - 3), barHeight);
        }
        ctx.globalAlpha = 1;
        animationFrame = requestAnimationFrame(drawActive);
    }

    function bootAudioGraph() {
        if (audioContext || !AudioContextCtor) return;
        audioContext = new AudioContextCtor();
        analyser = audioContext.createAnalyser();
        analyser.fftSize = 256;
        dataArray = new Uint8Array(analyser.frequencyBinCount);
        source = audioContext.createMediaElementSource(mirrorAudio);
        source.connect(analyser);
        analyser.connect(audioContext.destination);
    }

    function renderIdleLoop(timestamp = 0) {
        if (!mirrorAudio.paused || !isCanvasVisible || document.hidden) return;
        if (!idleDrawTime || timestamp - idleDrawTime > 80) {
            drawIdle();
            idleDrawTime = timestamp;
        }
        animationFrame = requestAnimationFrame(renderIdleLoop);
    }

    resizeCanvas();
    drawIdle();

    if ('IntersectionObserver' in window) {
        const visualizerObserver = new IntersectionObserver((entries) => {
            isCanvasVisible = entries.some((entry) => entry.isIntersecting);
            cancelAnimationFrame(animationFrame);
            if (mirrorAudio.paused && isCanvasVisible) {
                renderIdleLoop();
            }
        }, { threshold: 0.12 });
        visualizerObserver.observe(mirrorCanvas);
    } else {
        renderIdleLoop();
    }

    mirrorAudio.addEventListener('play', async () => {
        bootAudioGraph();
        if (!audioContext) return;
        if (audioContext.state === 'suspended') {
            await audioContext.resume();
        }
        cancelAnimationFrame(animationFrame);
        drawActive();
    });

    mirrorAudio.addEventListener('pause', () => {
        cancelAnimationFrame(animationFrame);
        renderIdleLoop();
    });

    mirrorAudio.addEventListener('ended', () => {
        cancelAnimationFrame(animationFrame);
        renderIdleLoop();
    });

    window.addEventListener('resize', () => {
        resizeCanvas();
        if (mirrorAudio.paused) drawIdle();
    });

    document.addEventListener('visibilitychange', () => {
        cancelAnimationFrame(animationFrame);
        if (!document.hidden && mirrorAudio.paused && isCanvasVisible) {
            renderIdleLoop();
        }
    });
}


// Decorative clips must not compete with the audio master for startup bandwidth.
function initMirrorMotion() {
    const videos = [...document.querySelectorAll('video[data-mirror-motion]')];
    if (!mirrorAudio || !videos.length || !('IntersectionObserver' in window)) return;
    const visible = new Set();
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

    function syncMotion() {
        const allowed = mirrorAudio.paused && !document.hidden
            && !reducedMotion.matches && !navigator.connection?.saveData;
        for (const video of videos) {
            if (!allowed || !visible.has(video)) {
                video.pause();
                continue;
            }
            const sources = video.querySelectorAll('source[data-src]');
            if (sources.length) {
                for (const source of sources) {
                    source.src = source.dataset.src;
                    delete source.dataset.src;
                }
                video.preload = 'metadata';
                video.load();
            }
            // A blocked decorative autoplay must never prevent audio playback.
            if (video.paused) video.play().catch(() => {});
        }
    }

    const observer = new IntersectionObserver(entries => {
        for (const entry of entries) {
            if (entry.isIntersecting && entry.intersectionRatio >= 0.25) visible.add(entry.target);
            else visible.delete(entry.target);
        }
        syncMotion();
    }, { threshold: 0.25 });
    videos.forEach(video => observer.observe(video));
    mirrorAudio.addEventListener('play', syncMotion);
    mirrorAudio.addEventListener('pause', syncMotion);
    mirrorAudio.addEventListener('ended', syncMotion);
    document.addEventListener('visibilitychange', syncMotion);
    reducedMotion.addEventListener('change', syncMotion);
}
initMirrorMotion();
