const snowDownloadLabels = {
    zh: {
        'full-score': '全谱',
        'lead-sheet': '主旋律谱',
        'vocal-score': '人声谱',
        charts: '分谱',
        'piano-arrangement': '钢琴编配'
    },
    en: {
        'full-score': 'Full Score',
        'lead-sheet': 'Lead Sheet',
        'vocal-score': 'Vocal Score',
        charts: 'Charts',
        'piano-arrangement': 'Piano Arrangement'
    }
};

let snowLanguage = localStorage.getItem('language') === 'en' ? 'en' : 'zh';

function snowText(key) {
    const lang = snowLanguage;
    const messages = {
        zh: {
            downloading: '下载中',
            incorrect: '密码不正确',
            failed: '下载失败，请稍后再试',
            network: '网络错误，请稍后再试',
            submit: '下载'
        },
        en: {
            downloading: 'Downloading',
            incorrect: 'Incorrect access code',
            failed: 'Download failed. Please try again later.',
            network: 'Network error. Please try again later.',
            submit: 'Download'
        }
    };
    return messages[lang][key];
}

// Resolve labels once. Changing language must not rebuild the player, forms or galleries.
const snowLabels = [];
function registerSnowLabel(element, property, en, zh = element[property]) {
    snowLabels.push({ element, property, zh, en });
}

document.querySelectorAll('[data-snow-en]').forEach((node) => {
    registerSnowLabel(node, 'textContent', node.dataset.snowEn);
});
document.querySelectorAll('[data-snow-alt]').forEach((node) => {
    registerSnowLabel(node, 'alt', node.dataset.snowAlt);
});
document.querySelectorAll('[data-snow-label]').forEach((node) => {
    registerSnowLabel(node, 'ariaLabel', node.dataset.snowLabel, node.getAttribute('aria-label'));
});

// Keep the published credits intact in the source. The last slash separates
// languages even for roles such as “Drums / percussion / 鼓与打击乐”.
document.querySelectorAll('.credits-card dt, .musician-list li > span, .resource-list > *').forEach((el) => {
    const node = el.lastChild;
    if (!node || node.nodeType !== Node.TEXT_NODE) return;
    const divider = node.data.lastIndexOf(' / ');
    if (divider < 0) return;
    const left = node.data.slice(0, divider).trim();
    const right = node.data.slice(divider + 3).trim();
    const gap = node.previousSibling ? ' ' : '';
    const [zh, en] = /[一-龥]/.test(left) ? [left, right] : [right, left];
    registerSnowLabel(node, 'data', gap + en, gap + zh);
});

function applySnowLanguage(language) {
    snowLanguage = window.ziPageSupportsEnglish === false || language !== 'en' ? 'zh' : 'en';
    document.documentElement.lang = snowLanguage === 'zh' ? 'zh-CN' : 'en';
    for (const label of snowLabels) {
        const value = label[snowLanguage];
        if (label.property === 'ariaLabel') label.element.setAttribute('aria-label', value);
        else label.element[label.property] = value;
    }
    document.querySelectorAll('[data-protected-file]').forEach((button) => {
        button.dataset.downloadLabel = snowDownloadLabels[snowLanguage][button.dataset.protectedFile];
    });
}

applySnowLanguage(snowLanguage);
window.addEventListener('recordlanguage', (event) => applySnowLanguage(event.detail));
window.addEventListener('site-language-change', (event) =>
    applySnowLanguage(event.detail?.language || localStorage.getItem('language')));

const audio = document.getElementById('snow-audio-player');
const canvas = document.getElementById('snow-visualizer');

if (audio && canvas) {
    const ctx = canvas.getContext('2d');
    const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
    let audioContext;
    let analyser;
    let source;
    let dataArray;
    let animationFrame;
    let idleDrawTime = 0;
    let isCanvasVisible = true;
    let seeded = 0;

    const palette = ['#ff8ab7', '#72ddff', '#eaf7ff', '#14243d'];

    function resizeCanvas() {
        const ratio = window.devicePixelRatio || 1;
        const rect = canvas.getBoundingClientRect();
        canvas.width = Math.max(1, Math.floor(rect.width * ratio));
        canvas.height = Math.max(1, Math.floor(rect.height * ratio));
    }

    function drawIdle() {
        const width = canvas.width;
        const height = canvas.height;
        ctx.clearRect(0, 0, width, height);
        for (let i = 0; i < 72; i += 1) {
            const x = (i / 71) * width;
            const base = Math.sin(i * 0.48 + seeded) * 0.28 + Math.sin(i * 0.13) * 0.2;
            const barHeight = (0.26 + Math.abs(base)) * height * 0.58;
            ctx.fillStyle = palette[i % palette.length];
            ctx.globalAlpha = 0.32;
            ctx.fillRect(x, (height - barHeight) / 2, Math.max(2, width / 120), barHeight);
        }
        seeded += 0.01;
        ctx.globalAlpha = 1;
    }

    function drawActive() {
        if (!analyser || !dataArray) return;
        analyser.getByteFrequencyData(dataArray);
        const width = canvas.width;
        const height = canvas.height;
        const bars = 88;
        const step = Math.floor(dataArray.length / bars);
        const barWidth = width / bars;

        ctx.clearRect(0, 0, width, height);
        for (let i = 0; i < bars; i += 1) {
            const value = dataArray[i * step] / 255;
            const eased = Math.pow(value, 0.82);
            const barHeight = Math.max(3, eased * height * 0.82);
            ctx.fillStyle = palette[i % palette.length];
            ctx.globalAlpha = 0.34 + eased * 0.56;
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
        source = audioContext.createMediaElementSource(audio);
        source.connect(analyser);
        analyser.connect(audioContext.destination);
    }

    function renderIdleLoop(timestamp = 0) {
        if (!audio.paused || !isCanvasVisible || document.hidden) return;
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
            if (audio.paused && isCanvasVisible) {
                renderIdleLoop();
            }
        }, { threshold: 0.12 });
        visualizerObserver.observe(canvas);
    } else {
        renderIdleLoop();
    }

    audio.addEventListener('play', async () => {
        bootAudioGraph();
        if (!audioContext) {
            return;
        }
        if (audioContext.state === 'suspended') {
            await audioContext.resume();
        }
        cancelAnimationFrame(animationFrame);
        drawActive();
    });

    audio.addEventListener('pause', () => {
        cancelAnimationFrame(animationFrame);
        renderIdleLoop();
    });

    audio.addEventListener('ended', () => {
        cancelAnimationFrame(animationFrame);
        renderIdleLoop();
    });

    window.addEventListener('resize', () => {
        resizeCanvas();
        if (audio.paused) drawIdle();
    });

    document.addEventListener('visibilitychange', () => {
        cancelAnimationFrame(animationFrame);
        if (!document.hidden && audio.paused && isCanvasVisible) {
            renderIdleLoop();
        }
    });
}

const protectedDownloadButtons = document.querySelectorAll('[data-protected-file]');
const downloadModal = document.getElementById('snow-download-modal');
const downloadForm = document.getElementById('snow-download-form');
const downloadPassword = document.getElementById('snow-download-password');
const downloadTarget = document.getElementById('snow-download-target');
const downloadStatus = document.getElementById('snow-download-status');
const closeDownloadButtons = document.querySelectorAll('[data-snow-download-close]');

if (protectedDownloadButtons.length && downloadModal && downloadForm && downloadPassword) {
    let pendingFile = '';
    let lastTrigger = null;
    let statusKey = '';

    function setDownloadStatus(key) {
        statusKey = key;
        if (downloadStatus) downloadStatus.textContent = key ? snowText(key) : '';
    }

    function updateDialogLanguage() {
        if (downloadModal.hidden) return;
        if (downloadTarget) downloadTarget.textContent = snowDownloadLabels[snowLanguage][pendingFile];
        setDownloadStatus(statusKey);
        const submit = downloadForm.querySelector('button[type="submit"]');
        if (submit?.disabled) submit.textContent = snowText('downloading');
    }
    window.addEventListener('recordlanguage', updateDialogLanguage);
    window.addEventListener('site-language-change', updateDialogLanguage);

    const downloadNames = {
        'full-score': 'snow-white-full-score.pdf',
        'lead-sheet': 'snow-white-lead-sheet.pdf',
        'vocal-score': 'snow-white-vocal-score.pdf',
        charts: 'snow-white-charts.pdf',
        'piano-arrangement': 'snow-white-piano-arrangement.pdf'
    };

    function openDownloadModal(button) {
        pendingFile = button.dataset.protectedFile || '';
        lastTrigger = button;
        if (downloadTarget) {
            downloadTarget.textContent = button.dataset.downloadLabel || 'Protected score file';
        }
        setDownloadStatus('');
        downloadPassword.value = '';
        downloadModal.hidden = false;
        downloadPassword.focus();
    }

    function closeDownloadModal() {
        downloadModal.hidden = true;
        pendingFile = '';
        downloadForm.reset();
        setDownloadStatus('');
        if (lastTrigger) {
            lastTrigger.focus();
        }
    }

    function saveBlob(blob, fileName) {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = fileName;
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
    }

    protectedDownloadButtons.forEach((button) => {
        button.addEventListener('click', () => openDownloadModal(button));
    });

    closeDownloadButtons.forEach((button) => {
        button.addEventListener('click', closeDownloadModal);
    });

    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && !downloadModal.hidden) {
            closeDownloadModal();
        }
    });

    downloadForm.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (!pendingFile) return;

        const submitButton = downloadForm.querySelector('button[type="submit"]');
        if (submitButton) {
            submitButton.disabled = true;
            submitButton.textContent = snowText('downloading');
        }
        setDownloadStatus('');

        try {
            const response = await fetch('/api/snow-white/download', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    file: pendingFile,
                    password: downloadPassword.value
                })
            });

            if (!response.ok) {
                setDownloadStatus(response.status === 401 ? 'incorrect' : 'failed');
                return;
            }

            const blob = await response.blob();
            saveBlob(blob, downloadNames[pendingFile] || 'snow-white-score.pdf');
            closeDownloadModal();
        } catch (_error) {
            setDownloadStatus('network');
        } finally {
            if (submitButton) {
                submitButton.disabled = false;
                submitButton.textContent = snowText('submit');
            }
        }
    });
}
