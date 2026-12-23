import '@fontsource-variable/space-grotesk';
import './themes/steel.css';
import './base.css';
import { mount } from 'svelte';
import App from './App.svelte';

mount(App, { target: document.getElementById('app')! });
