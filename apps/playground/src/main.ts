import { createApp } from 'vue';
// Structure first: it declares the `karapax` cascade layer, so that layer
// comes before Tailwind's and every utility wins without !important.
import '@karapax/core/structure.css';
import './styles/main.css';
import App from './App.vue';

createApp(App).mount('#app');
