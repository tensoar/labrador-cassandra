/// <reference types="vite/client" />
import type { LabradorAPI } from '../shared/types';

declare global {
  interface Window {
    labrador?: LabradorAPI;
  }
}

export {};
