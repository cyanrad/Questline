import '@fontsource-variable/space-grotesk';
import '@fontsource-variable/fraunces';
import '@fontsource/monocraft';
import '@fontsource/vt323';
import './themes/steel.css';
import './themes/ember.css';
import './themes/parchment.css';
import './themes/abyss.css';
import './themes/phosphor.css';
import './themes/overworld.css';
import './base.css';
import { mount } from 'svelte';
import App from './App.svelte';

mount(App, { target: document.getElementById('app')! });
