function getOnePersonLanguage() {
    if (window.ziPageSupportsEnglish === false) return 'zh';
    return localStorage.getItem('language') === 'en' ? 'en' : 'zh';
}

// Capture text leaves only. Toggling languages must not replace players or chapters.
const onePersonCopy = [];
for (const el of document.querySelectorAll('[data-one-en]')) {
    onePersonCopy.push({ el, zh: el.textContent, en: el.dataset.oneEn });
}
for (const el of document.querySelectorAll('[data-one-label]')) {
    const attr = el.matches('img') ? 'alt' : el.matches('iframe') ? 'title' : 'aria-label';
    onePersonCopy.push({ el, attr, zh: el.dataset.oneLabel, en: el.getAttribute(attr) });
}
// The archive stores credit labels as "English / 中文", including "Drums / percussion".
for (const el of document.querySelectorAll('.voice-card > span, .credits-card dt, .musician-list span, .one-person-hero .snow-kicker, .one-person-hero .snow-meta-grid span')) {
    const label = el.textContent;
    const split = label.lastIndexOf(' / ');
    if (split >= 0) onePersonCopy.push({ el, zh: label.slice(split + 3), en: label.slice(0, split) });
}
for (const el of document.querySelectorAll('.one-person-page .snow-section .snow-kicker, .one-person-hero .snow-hero-cta a, .one-person-mv .snow-mv-actions a:not([data-one-en]), .one-person-voices .section-lede, .credits-card h3, .credits-note, .one-person-footer a')) {
    const [zh, en] = el.textContent.split(' / ');
    if (en) onePersonCopy.push({ el, zh, en });
}
let onePersonLanguage = getOnePersonLanguage();
function syncOnePersonButton() {
    if (!playToggle || !audio) return;
    const english = onePersonLanguage === 'en';
    if (playToggle.dataset.state === 'error') {
        playToggle.textContent = english ? 'Use the audio controls' : '请使用播放器';
    } else if (audio.paused) {
        playToggle.textContent = english ? 'Play master' : '播放母带';
    } else {
        playToggle.textContent = english ? 'Pause master' : '暂停母带';
    }
    playToggle.setAttribute('aria-pressed', String(!audio.paused));
}

function applyOnePersonLanguage(event) {
    const requested = event?.detail?.language || event?.detail;
    onePersonLanguage = ['zh', 'en'].includes(requested) ? requested : getOnePersonLanguage();
    document.documentElement.lang = onePersonLanguage === 'zh' ? 'zh-CN' : 'en';
    for (const entry of onePersonCopy) {
        const value = entry[onePersonLanguage];
        if (entry.attr) entry.el.setAttribute(entry.attr, value);
        else if (entry.el.textContent !== value) entry.el.textContent = value;
    }
    syncOnePersonButton();
}

const audio = document.getElementById('one-person-audio-player');
const playToggle = document.getElementById('one-person-play-toggle');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const mvPlayer = document.getElementById('one-person-mv-player');
const sessionVideos = Array.from(document.querySelectorAll('.one-person-page video')).filter((video) => video !== mvPlayer);

applyOnePersonLanguage();
window.addEventListener('recordlanguage', applyOnePersonLanguage);
window.addEventListener('site-language-change', applyOnePersonLanguage);

function videoSource(video) {
    return video.querySelector('source[data-src]');
}

function unloadVideo(video) {
    const source = videoSource(video);
    video.pause();
    if (!source?.hasAttribute('src')) return;
    source.removeAttribute('src');
    video.load();
}

function audioIsPlaying() {
    return Boolean(audio && !audio.paused && !audio.ended) || Boolean(mvPlayer && !mvPlayer.paused && !mvPlayer.ended);
}

function loadVisibleVideo(video) {
    if (video.dataset.inView !== 'true' || reducedMotion.matches || audioIsPlaying() || !video.getClientRects().length) return;
    const source = videoSource(video);
    if (!source) return;
    if (!source.hasAttribute('src')) {
        source.src = source.dataset.src;
        video.load();
    }
    if (video.hasAttribute('data-autoplay')) {
        video.play().catch(() => {});
    }
}

function resumeVisibleVideos() {
    sessionVideos.forEach(loadVisibleVideo);
}

if ('IntersectionObserver' in window) {
    const videoObserver = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
            entry.target.dataset.inView = entry.isIntersecting ? 'true' : 'false';
            if (entry.isIntersecting) {
                loadVisibleVideo(entry.target);
            } else {
                unloadVideo(entry.target);
            }
        });
    }, { threshold: 0.1 });
    sessionVideos.forEach((video) => videoObserver.observe(video));
} else {
    sessionVideos.forEach((video) => {
        const bounds = video.getBoundingClientRect();
        video.dataset.inView = bounds.bottom > 0 && bounds.top < window.innerHeight ? 'true' : 'false';
    });
    resumeVisibleVideos();
}

reducedMotion.addEventListener?.('change', () => {
    if (reducedMotion.matches) {
        sessionVideos.forEach(unloadVideo);
    } else {
        resumeVisibleVideos();
    }
});

if (audio && playToggle) {
    const updatePlayToggle = () => {
        delete playToggle.dataset.state;
        syncOnePersonButton();
    };

    playToggle.addEventListener('click', async () => {
        if (!audio.paused) {
            audio.pause();
            return;
        }
        try {
            await audio.play();
        } catch {
            playToggle.dataset.state = 'error';
            syncOnePersonButton();
        }
    });

    audio.addEventListener('play', updatePlayToggle);
    audio.addEventListener('play', () => sessionVideos.forEach(unloadVideo));
    for (const eventName of ['pause', 'ended']) {
        audio.addEventListener(eventName, () => {
            updatePlayToggle();
            resumeVisibleVideos();
        });
    }
}

if (mvPlayer) {
    mvPlayer.addEventListener('play', () => {
        if (audio && !audio.paused) audio.pause();
        sessionVideos.forEach(unloadVideo);
    });
    for (const eventName of ['pause', 'ended']) {
        mvPlayer.addEventListener(eventName, resumeVisibleVideos);
    }
    if (audio) {
        audio.addEventListener('play', () => {
            if (!mvPlayer.paused) mvPlayer.pause();
        });
    }
}

window.addEventListener('load', () => {
    if (!window.location.hash) return;
    window.setTimeout(() => document.getElementById(window.location.hash.slice(1))?.scrollIntoView({ block: 'start' }), 120);
});
