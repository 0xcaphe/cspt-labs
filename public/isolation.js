import { APP_ORIGIN } from './config.js';

const checkUrl = APP_ORIGIN + '/opener-check';
const frame = document.getElementById('isolation-frame');
const openHelp = document.getElementById('open-help');
const back = document.getElementById('back-to-lab');

openHelp.addEventListener('click', () => window.open(checkUrl, '_blank'));
back.href = APP_ORIGIN + '/#level-3';
frame.src = checkUrl;
