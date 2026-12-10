import { createApp } from 'vue';
// Structure first: it declares the `karapax` cascade layer, so that layer
// comes before Tailwind's and the demo skins win without !important.
import '@karapax/core/structure.css';
import './main.css';
import App from './App.vue';

createApp(App).mount('#app');
