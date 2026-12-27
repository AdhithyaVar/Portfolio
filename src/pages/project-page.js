import '../styles/fonts.css';
import '../styles/base.css';
import '../styles/project-page.css';
import '../styles/theme-switcher.css';
import '../styles/page-transition.css';
import '../components/compass-cursor.js';
import { initCinematicLinks } from '../components/cinematic-links.js';
import { initCinematicEntry, signalPageReady } from '../components/page-transition.js';
import { mountThemeSwitcher } from '../components/theme-switcher.js';
import { initProjectSky } from '../scene/project-sky.js';
import { mountProjectStage } from '../scene/project-stage.js';

initCinematicEntry();
mountThemeSwitcher();
initProjectSky();
initCinematicLinks();

const host = document.querySelector('[data-pp-stage]');
if (host) mountProjectStage(host);
else signalPageReady();
