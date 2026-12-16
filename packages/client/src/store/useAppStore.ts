import { create } from 'zustand';
import type {
Workspace,
Collection,
Folder,
Environment,
ApiRequestData,
ApiResponseData,
HttpMethod,
KeyValueItem,
TestResultItem,
Flow,
FlowNode,
FlowNodeType,
FlowExecutionReport,
FlowStepLog,
User,
UserRole,
UserPermissions,
AccessRequest,
TeamLimitRequest,
CollectionVariable,
} from '@internalapi/shared';
import { executeScript, interpolateVariables, interpolateDeep, resolveUserPermissions } from '@internalapi/shared';
import { downloadCollectionAsJson } from '../utils/export-collection.js';

export type ThemeId =
| 'dark'
| 'midnight'
| 'light'
| 'warm-paper'
| 'sage-latte'
| 'catppuccin-mocha'
| 'gruvbox-warm'
| 'rose-pine-moon'
| 'forest-moss'
| 'nord'
| 'dracula'
| 'emerald'
| 'cyberpunk'
| 'solarized'
| 'dim-graphite'
| 'night-ember'
| 'ocean-mist'
| 'mist-light'
| 'sepia-reader'
| (string & {});

/** Response / code syntax colors. Kept soft and low-saturation so they read as ink, not highlighter. */
export interface SyntaxTokens {
key: string;
string: string;
number: string;
boolean: string;
null: string;
punctuation: string;
}

const DEFAULT_DARK_SYNTAX: SyntaxTokens = {
key: '#9cb8d8',
string: '#a8c99a',
number: '#d9b98c',
boolean: '#c3a8de',
null: '#8f97a8',
punctuation: '#7d8596',
};

const DEFAULT_LIGHT_SYNTAX: SyntaxTokens = {
key: '#2f5d8a',
string: '#3d6e3a',
number: '#8a5a1c',
boolean: '#6b4a99',
null: '#6b7280',
punctuation: '#7b8494',
};

/** Per-theme syntax palettes, kept apart so server/OTA theme definitions still pick them up by id. */
export const THEME_SYNTAX: Record<string, SyntaxTokens> = {
dark: { key: '#9cb8d8', string: '#a8c99a', number: '#d9b98c', boolean: '#c3a8de', null: '#8f97a8', punctuation: '#6f7889' },
midnight: { key: '#8fb4dc', string: '#9ccbb0', number: '#dcc08f', boolean: '#b8a6e0', null: '#8592ab', punctuation: '#6a7a98' },
light: DEFAULT_LIGHT_SYNTAX,
'warm-paper': { key: '#6a4a2a', string: '#4f6b2e', number: '#9a5a1e', boolean: '#7a4a6e', null: '#7d705e', punctuation: '#9a8c76' },
'sage-latte': { key: '#2e5a6e', string: '#3d6b42', number: '#8a5f1e', boolean: '#6a4f8a', null: '#687d71', punctuation: '#8a9c90' },
'catppuccin-mocha': { key: '#a9bde8', string: '#b4d4a8', number: '#e8c4a0', boolean: '#cbb4e8', null: '#8c91a8', punctuation: '#7a7f99' },
'gruvbox-warm': { key: '#a9b893', string: '#c7b27a', number: '#d8a172', boolean: '#c99aa8', null: '#928374', punctuation: '#857668' },
'rose-pine-moon': { key: '#a9c4cc', string: '#e3c79e', number: '#e6aeb0', boolean: '#c2b0dc', null: '#8a85a3', punctuation: '#7a7596' },
'forest-moss': { key: '#9fc0b0', string: '#b8c99a', number: '#d4b98a', boolean: '#c0aacc', null: '#7f9081', punctuation: '#6e7f70' },
nord: { key: '#93b8cc', string: '#a9c09a', number: '#cdb898', boolean: '#b9a3c4', null: '#8899b3', punctuation: '#7686a0' },
dracula: { key: '#a6c4e6', string: '#b6d4a4', number: '#e0cc9a', boolean: '#c5b0e8', null: '#8a90ab', punctuation: '#767c99' },
emerald: { key: '#9cc6c8', string: '#a6cfa8', number: '#d8bf8e', boolean: '#bfaed8', null: '#7f9a91', punctuation: '#6a8a80' },
cyberpunk: { key: '#a9b6e0', string: '#a8cdb8', number: '#e0bd96', boolean: '#d0a8d0', null: '#8f84a6', punctuation: '#7d7296' },
solarized: { key: '#8eb4c8', string: '#b3ba86', number: '#d4b27a', boolean: '#b9a6cc', null: '#7a9098', punctuation: '#5f7a82' },
'dim-graphite': { key: '#a3b4c8', string: '#b0c4a4', number: '#d1bc9a', boolean: '#bcaed0', null: '#8a8f98', punctuation: '#737882' },
'night-ember': { key: '#d6b48a', string: '#b9bf8c', number: '#e0a37a', boolean: '#cfa0a0', null: '#8f8070', punctuation: '#7d6f60' },
'ocean-mist': { key: '#9ec3d6', string: '#a9cdb4', number: '#d9c094', boolean: '#b8b0dc', null: '#7f95a3', punctuation: '#6b8291' },
'mist-light': { key: '#335f86', string: '#3f6d48', number: '#8c5b22', boolean: '#664f96', null: '#6a7380', punctuation: '#808a98' },
'sepia-reader': { key: '#6b4423', string: '#566b2c', number: '#94531f', boolean: '#7a4566', null: '#857560', punctuation: '#a08e74' },
};

export function getThemeSyntax(themeDef: ThemeDefinition): SyntaxTokens {
return themeDef.syntax || THEME_SYNTAX[themeDef.id] || (themeDef.category === 'light' ? DEFAULT_LIGHT_SYNTAX : DEFAULT_DARK_SYNTAX);
}

export interface ThemeTokens {
bgBase: string;
bgSurface: string;
bgElevated: string;
bgHover: string;
borderSubtle: string;
borderStrong: string;
textPrimary: string;
textSecondary: string;
textMuted: string;
accent: string;
accentHover: string;
accentSoft: string;
accentText: string;
success: string;
warning: string;
danger: string;
scrollbarThumb: string;
scrollbarTrack: string;
}

export interface ThemeDefinition {
id: string;
name: string;
description: string;
category: 'dark' | 'light';
isOta?: boolean;
version?: string;
badge?: string;
colors: ThemeTokens;
syntax?: SyntaxTokens;
}

export const BUILT_IN_THEMES: ThemeDefinition[] = [
{
id: 'dark',
name: 'Obsidian Carbon',
description: 'Softened low-halation charcoal dark mode with balanced off-white text and warm amber accents.',
category: 'dark',
version: '1.3.0',
badge: 'Eye-Tuned',
colors: {
bgBase: '#111318',
bgSurface: '#171a21',
bgElevated: '#1e222b',
bgHover: '#262b36',
borderSubtle: '#262b36',
borderStrong: '#363d4d',
textPrimary: '#e6e9ef',
textSecondary: '#bcc3d0',
textMuted: '#7c8599',
accent: '#ea7c3c',
accentHover: '#d96b2b',
accentSoft: 'rgba(234, 124, 60, 0.14)',
accentText: '#f2965e',
success: '#2bb673',
warning: '#e5a93c',
danger: '#e55c70',
scrollbarThumb: '#2e3442',
scrollbarTrack: '#111318',
},
},
{
id: 'midnight',
name: 'Twilight Slate',
description: 'Calming twilight indigo-slate workspace tuned to reduce blue-light glare during night debugging.',
category: 'dark',
version: '1.3.0',
badge: 'Eye-Tuned',
colors: {
bgBase: '#0e131f',
bgSurface: '#141b2b',
bgElevated: '#1b2438',
bgHover: '#232f47',
borderSubtle: '#232f47',
borderStrong: '#334363',
textPrimary: '#e2e8f0',
textSecondary: '#b8c4d9',
textMuted: '#7888a6',
accent: '#56a8e8',
accentHover: '#3d94d6',
accentSoft: 'rgba(86, 168, 232, 0.14)',
accentText: '#7cc0f5',
success: '#38c793',
warning: '#eab348',
danger: '#eb6e80',
scrollbarThumb: '#293754',
scrollbarTrack: '#0e131f',
},
},
{
id: 'light',
name: 'Daylight Soft',
description: 'Anti-glare soft alabaster paper surfaces with comfortable slate ink and muted terracotta highlights.',
category: 'light',
version: '1.3.0',
badge: 'Eye-Tuned',
colors: {
bgBase: '#eceff3',
bgSurface: '#f7f8fa',
bgElevated: '#eef1f5',
bgHover: '#e3e7ed',
borderSubtle: '#dce1e8',
borderStrong: '#c5cdd8',
textPrimary: '#1e293b',
textSecondary: '#475569',
textMuted: '#6e7c91',
accent: '#d96226',
accentHover: '#bf5119',
accentSoft: 'rgba(217, 98, 38, 0.11)',
accentText: '#c2531b',
success: '#15805d',
warning: '#c27815',
danger: '#cf364c',
scrollbarThumb: '#c5cdd8',
scrollbarTrack: '#eceff3',
},
},
{
id: 'warm-paper',
name: 'Warm Paper',
description: 'E-ink inspired warm cream and ivory palette designed to eliminate harsh white screen glare.',
category: 'light',
version: '1.3.0',
badge: 'Warm Light',
colors: {
bgBase: '#f2ece1',
bgSurface: '#faf6ee',
bgElevated: '#efe8da',
bgHover: '#e5dccb',
borderSubtle: '#e0d6c3',
borderStrong: '#cbbda4',
textPrimary: '#2c261f',
textSecondary: '#544a3d',
textMuted: '#7d705e',
accent: '#c85a28',
accentHover: '#b04a1c',
accentSoft: 'rgba(200, 90, 40, 0.12)',
accentText: '#b54d1f',
success: '#2d7a53',
warning: '#b87614',
danger: '#c43b45',
scrollbarThumb: '#cbbda4',
scrollbarTrack: '#f2ece1',
},
},
{
id: 'sage-latte',
name: 'Botanical Sage',
description: 'Restful mineral-sage daylight palette with soft eucalyptus accents for fatigue-free reading.',
category: 'light',
version: '1.3.0',
badge: 'Warm Light',
colors: {
bgBase: '#e7ede8',
bgSurface: '#f3f7f4',
bgElevated: '#e4ece6',
bgHover: '#d7e2da',
borderSubtle: '#d0ddd4',
borderStrong: '#b5c7bb',
textPrimary: '#1e2b24',
textSecondary: '#415449',
textMuted: '#687d71',
accent: '#2b7a5b',
accentHover: '#216349',
accentSoft: 'rgba(43, 122, 91, 0.12)',
accentText: '#236b4e',
success: '#267854',
warning: '#b87a19',
danger: '#c73e4d',
scrollbarThumb: '#b5c7bb',
scrollbarTrack: '#e7ede8',
},
},
{
id: 'catppuccin-mocha',
name: 'Mocha Velvet',
description: 'Low-glare warm mocha surfaces paired with soft lavender-cream typography and gentle peach accents.',
category: 'dark',
version: '1.3.0',
badge: 'Low-Glare',
colors: {
bgBase: '#181825',
bgSurface: '#1e1e2e',
bgElevated: '#27273a',
bgHover: '#313247',
borderSubtle: '#313247',
borderStrong: '#45475e',
textPrimary: '#cdd6f4',
textSecondary: '#a6adc8',
textMuted: '#7f849c',
accent: '#e68a65',
accentHover: '#d67852',
accentSoft: 'rgba(230, 138, 101, 0.15)',
accentText: '#f0a282',
success: '#8bd59d',
warning: '#eed49f',
danger: '#ed8796',
scrollbarThumb: '#3b3d54',
scrollbarTrack: '#181825',
},
},
{
id: 'gruvbox-warm',
name: 'Gruvbox Amber',
description: 'Earthy warm espresso-charcoal dark theme with zero harsh blue tones and creamy parchment text.',
category: 'dark',
version: '1.3.0',
badge: 'Low-Glare',
colors: {
bgBase: '#1d2021',
bgSurface: '#262727',
bgElevated: '#302f2e',
bgHover: '#3c3937',
borderSubtle: '#3c3836',
borderStrong: '#504945',
textPrimary: '#ebdbb2',
textSecondary: '#d5c4a1',
textMuted: '#928374',
accent: '#d79921',
accentHover: '#c28617',
accentSoft: 'rgba(215, 153, 33, 0.15)',
accentText: '#fabd2f',
success: '#98971a',
warning: '#d79921',
danger: '#cc241d',
scrollbarThumb: '#48423e',
scrollbarTrack: '#1d2021',
},
},
{
id: 'rose-pine-moon',
name: 'Rosé Pine Dusk',
description: 'Muted twilight mauve-slate canvas with soft ivory text and gentle rose-gold accents.',
category: 'dark',
version: '1.3.0',
badge: 'Low-Glare',
colors: {
bgBase: '#1f1d2e',
bgSurface: '#26233a',
bgElevated: '#312e49',
bgHover: '#3b3757',
borderSubtle: '#393552',
borderStrong: '#4e496e',
textPrimary: '#e0def4',
textSecondary: '#b8b5d1',
textMuted: '#817c9c',
accent: '#ea9a97',
accentHover: '#db8683',
accentSoft: 'rgba(234, 154, 151, 0.15)',
accentText: '#f2b1ae',
success: '#9ccfd8',
warning: '#f6c177',
danger: '#eb6f92',
scrollbarThumb: '#443f61',
scrollbarTrack: '#1f1d2e',
},
},
{
id: 'forest-moss',
name: 'Deep Moss',
description: 'Matte organic olive-charcoal workspace crafted for calm, multi-hour engineering focus.',
category: 'dark',
version: '1.3.0',
badge: 'Low-Glare',
colors: {
bgBase: '#141815',
bgSurface: '#1b201c',
bgElevated: '#232a25',
bgHover: '#2c352e',
borderSubtle: '#2b342d',
borderStrong: '#3c493f',
textPrimary: '#dce3dc',
textSecondary: '#b4c2b5',
textMuted: '#788a7a',
accent: '#5ca374',
accentHover: '#4b8f62',
accentSoft: 'rgba(92, 163, 116, 0.15)',
accentText: '#78bd8f',
success: '#5ca374',
warning: '#cfa24e',
danger: '#d46666',
scrollbarThumb: '#333e35',
scrollbarTrack: '#141815',
},
},
{
id: 'nord',
name: 'Arctic Nord',
description: 'Cool Scandinavian polar slate palette with calming frost cyan accents.',
category: 'dark',
version: '1.3.0',
badge: 'Eye-Tuned',
colors: {
bgBase: '#242933',
bgSurface: '#2e3440',
bgElevated: '#3b4252',
bgHover: '#434c5e',
borderSubtle: '#434c5e',
borderStrong: '#4c566a',
textPrimary: '#e5e9f0',
textSecondary: '#d8dee9',
textMuted: '#8899b3',
accent: '#88c0d0',
accentHover: '#77b1c2',
accentSoft: 'rgba(136, 192, 208, 0.16)',
accentText: '#8fbcbb',
success: '#a3be8c',
warning: '#ebcb8b',
danger: '#bf616a',
scrollbarThumb: '#4c566a',
scrollbarTrack: '#242933',
},
},
{
id: 'dracula',
name: 'Dracula Soft',
description: 'Velvet charcoal surfaces with toned-down violet highlights for comfortable contrast.',
category: 'dark',
version: '1.3.0',
badge: 'Eye-Tuned',
colors: {
bgBase: '#1c1e26',
bgSurface: '#232630',
bgElevated: '#2b2e3b',
bgHover: '#353949',
borderSubtle: '#36394a',
borderStrong: '#4c5069',
textPrimary: '#ececf1',
textSecondary: '#c5c8da',
textMuted: '#8289a8',
accent: '#a984e8',
accentHover: '#966fd9',
accentSoft: 'rgba(169, 132, 232, 0.16)',
accentText: '#c3a6f5',
success: '#5ad683',
warning: '#e6db7a',
danger: '#eb6767',
scrollbarThumb: '#44475a',
scrollbarTrack: '#1c1e26',
},
},
{
id: 'emerald',
name: 'Emerald Sage',
description: 'Softened forest-slate console aesthetic with gentle mint-emerald telemetry accents.',
category: 'dark',
version: '1.3.0',
badge: 'Eye-Tuned',
colors: {
bgBase: '#0f1715',
bgSurface: '#141f1c',
bgElevated: '#1b2925',
bgHover: '#22342f',
borderSubtle: '#22352f',
borderStrong: '#304a42',
textPrimary: '#e2eee9',
textSecondary: '#b5cfc5',
textMuted: '#729488',
accent: '#2bb082',
accentHover: '#22966e',
accentSoft: 'rgba(43, 176, 130, 0.15)',
accentText: '#52c99f',
success: '#2bb082',
warning: '#e0a43b',
danger: '#e06072',
scrollbarThumb: '#283d37',
scrollbarTrack: '#0f1715',
},
},
{
id: 'cyberpunk',
name: 'Dusk Plum',
description: 'Muted ultraviolet night theme with softened rose-berry accents that avoid neon glare.',
category: 'dark',
version: '1.3.0',
badge: 'Eye-Tuned',
colors: {
bgBase: '#15111f',
bgSurface: '#1c1729',
bgElevated: '#241e34',
bgHover: '#2e2642',
borderSubtle: '#2f2745',
borderStrong: '#433861',
textPrimary: '#ede8f5',
textSecondary: '#c9bede',
textMuted: '#897ca3',
accent: '#e05a7a',
accentHover: '#cc4767',
accentSoft: 'rgba(224, 90, 122, 0.15)',
accentText: '#ed7b96',
success: '#42bfa8',
warning: '#e6be49',
danger: '#e05a7a',
scrollbarThumb: '#382e52',
scrollbarTrack: '#15111f',
},
},
{
id: 'solarized',
name: 'Solarized Dusk',
description: 'Precision-engineered warm teal-slate palette with creamy parchment text to eliminate eye fatigue.',
category: 'dark',
version: '1.3.0',
badge: 'Eye-Tuned',
colors: {
bgBase: '#00212b',
bgSurface: '#002b36',
bgElevated: '#073642',
bgHover: '#0d4452',
borderSubtle: '#0e4959',
borderStrong: '#1a6175',
textPrimary: '#e8e2cf',
textSecondary: '#a3b2b2',
textMuted: '#6f878f',
accent: '#2aa198',
accentHover: '#21867e',
accentSoft: 'rgba(42, 161, 152, 0.16)',
accentText: '#4fd1c5',
success: '#859900',
warning: '#b58900',
danger: '#dc322f',
scrollbarThumb: '#145363',
scrollbarTrack: '#00212b',
},
},
{
id: 'dim-graphite',
name: 'Dim Graphite',
description: 'Neutral mid-gray dark mode with no pure black or pure white, for long sessions in bright offices.',
category: 'dark',
version: '1.4.0',
badge: 'Eye-Tuned',
colors: {
bgBase: '#1f2124',
bgSurface: '#25282c',
bgElevated: '#2c3035',
bgHover: '#353a40',
borderSubtle: '#33373d',
borderStrong: '#454b53',
textPrimary: '#d9dce1',
textSecondary: '#b3b8c0',
textMuted: '#858b95',
accent: '#7d9cc4',
accentHover: '#6b8ab3',
accentSoft: 'rgba(125, 156, 196, 0.15)',
accentText: '#9db6d6',
success: '#7fb88a',
warning: '#d2ac6a',
danger: '#d47a7a',
scrollbarThumb: '#3d4249',
scrollbarTrack: '#1f2124',
},
},
{
id: 'night-ember',
name: 'Night Ember',
description: 'Blue-light-free warm brown dark mode for late-night work; amber ink on soft cocoa.',
category: 'dark',
version: '1.4.0',
badge: 'Night',
colors: {
bgBase: '#1a1612',
bgSurface: '#211c17',
bgElevated: '#29231d',
bgHover: '#332b24',
borderSubtle: '#322a22',
borderStrong: '#473c31',
textPrimary: '#e6d9c6',
textSecondary: '#c4b49c',
textMuted: '#8f7f6a',
accent: '#d08a4e',
accentHover: '#bb7a42',
accentSoft: 'rgba(208, 138, 78, 0.15)',
accentText: '#e0a06a',
success: '#a6b06e',
warning: '#d9a55a',
danger: '#d4756a',
scrollbarThumb: '#3d342b',
scrollbarTrack: '#1a1612',
},
},
{
id: 'ocean-mist',
name: 'Ocean Mist',
description: 'Soft deep-sea blue-gray with muted seafoam accents and gentle, even contrast.',
category: 'dark',
version: '1.4.0',
badge: 'Low-Glare',
colors: {
bgBase: '#151d24',
bgSurface: '#1a242c',
bgElevated: '#212d37',
bgHover: '#293742',
borderSubtle: '#283540',
borderStrong: '#384a57',
textPrimary: '#d8e3ea',
textSecondary: '#afc0cc',
textMuted: '#7890a0',
accent: '#5fa8a8',
accentHover: '#4f9595',
accentSoft: 'rgba(95, 168, 168, 0.15)',
accentText: '#7fc2c2',
success: '#78b896',
warning: '#d4b072',
danger: '#d47f86',
scrollbarThumb: '#304150',
scrollbarTrack: '#151d24',
},
},
{
id: 'mist-light',
name: 'Mist Light',
description: 'Cool fog-gray light mode with no bright white surfaces, for daytime work without glare.',
category: 'light',
version: '1.4.0',
badge: 'Eye-Tuned',
colors: {
bgBase: '#e4e8ec',
bgSurface: '#eef1f4',
bgElevated: '#e6eaee',
bgHover: '#dce1e6',
borderSubtle: '#d3d9df',
borderStrong: '#bcc4cc',
textPrimary: '#243040',
textSecondary: '#4a5666',
textMuted: '#6f7a88',
accent: '#3f6f9c',
accentHover: '#335f88',
accentSoft: 'rgba(63, 111, 156, 0.12)',
accentText: '#335f88',
success: '#2f7a52',
warning: '#a8701c',
danger: '#b8464f',
scrollbarThumb: '#bcc4cc',
scrollbarTrack: '#e4e8ec',
},
},
{
id: 'sepia-reader',
name: 'Sepia Reader',
description: 'Book-page sepia with brown ink and lower contrast, like reading on paper.',
category: 'light',
version: '1.4.0',
badge: 'Warm Light',
colors: {
bgBase: '#ebe0cc',
bgSurface: '#f3ead9',
bgElevated: '#ece2cf',
bgHover: '#e2d5bd',
borderSubtle: '#dccdb2',
borderStrong: '#c7b597',
textPrimary: '#3b2f22',
textSecondary: '#5e4e3b',
textMuted: '#857360',
accent: '#9c5a2c',
accentHover: '#874c22',
accentSoft: 'rgba(156, 90, 44, 0.12)',
accentText: '#874c22',
success: '#4d6e30',
warning: '#a06a1a',
danger: '#a8443c',
scrollbarThumb: '#c7b597',
scrollbarTrack: '#ebe0cc',
},
},
];

// Solid colored backgrounds that keep white text on light themes
const SOLID_BG_CLASSES = [
'orange', 'rose', 'red', 'emerald', 'green', 'blue', 'purple', 'amber', 'cyan', 'indigo', 'sky', 'teal',
].flatMap((hue) => [`bg-${hue}-500`, `bg-${hue}-600`, `bg-${hue}-700`]).concat(['bg-gray-700']);

/**

* Injects live CSS variables and scoped theme rules into the document so all
* panels, borders, accents, scrollbars, and light/dark surfaces update immediately.
*/
export function applyDynamicThemeStyles(themeDef: ThemeDefinition): void {
if (typeof document === 'undefined') return;

const root = document.documentElement;
const c = themeDef.colors;
const isLight = themeDef.category === 'light';

root.className = `theme-${themeDef.id}`;
root.setAttribute('data-theme', themeDef.id);
root.style.colorScheme = isLight ? 'light' : 'dark';

root.style.setProperty('--ia-bg-base', c.bgBase);
root.style.setProperty('--ia-bg-surface', c.bgSurface);
root.style.setProperty('--ia-bg-elevated', c.bgElevated);
root.style.setProperty('--ia-bg-hover', c.bgHover);
root.style.setProperty('--ia-border-subtle', c.borderSubtle);
root.style.setProperty('--ia-border-strong', c.borderStrong);
root.style.setProperty('--ia-text-primary', c.textPrimary);
root.style.setProperty('--ia-text-secondary', c.textSecondary);
root.style.setProperty('--ia-text-muted', c.textMuted);
root.style.setProperty('--ia-accent', c.accent);
root.style.setProperty('--ia-accent-hover', c.accentHover);
root.style.setProperty('--ia-accent-soft', c.accentSoft);
root.style.setProperty('--ia-accent-text', c.accentText);
root.style.setProperty('--ia-success', c.success);
root.style.setProperty('--ia-warning', c.warning);
root.style.setProperty('--ia-danger', c.danger);

const syn = getThemeSyntax(themeDef);
root.style.setProperty('--ia-syn-key', syn.key);
root.style.setProperty('--ia-syn-string', syn.string);
root.style.setProperty('--ia-syn-number', syn.number);
root.style.setProperty('--ia-syn-boolean', syn.boolean);
root.style.setProperty('--ia-syn-null', syn.null);
root.style.setProperty('--ia-syn-punct', syn.punctuation);

const styleId = 'internalapi-dynamic-theme-engine';
let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
if (!styleEl) {
styleEl = document.createElement('style');
styleEl.id = styleId;
document.head.appendChild(styleEl);
}

styleEl.textContent = `
:root, html.theme-${themeDef.id} {
background-color: ${c.bgBase};
color: ${c.textPrimary};
}

body {
  background-color: ${c.bgBase} !important;
  color: ${c.textPrimary} !important;
  transition: background-color 180ms ease, color 180ms ease;
}

/* Core Surface Elevation Overrides */
.bg-gray-950,
.bg-gray-950\\/95,
.bg-gray-950\\/90,
.bg-gray-950\\/80,
.bg-gray-950\\/70,
.bg-gray-950\\/60,
.bg-gray-950\\/50,
.bg-gray-950\\/40,
.bg-gray-950\\/30 {
  background-color: ${c.bgBase} !important;
}

.bg-gray-900,
.bg-gray-900\\/95,
.bg-gray-900\\/90,
.bg-gray-900\\/80,
.bg-gray-900\\/70,
.bg-gray-900\\/60,
.bg-gray-900\\/50,
.bg-gray-900\\/40,
.bg-gray-900\\/30 {
  background-color: ${c.bgSurface} !important;
}

.bg-gray-800,
.bg-gray-800\\/90,
.bg-gray-800\\/80,
.bg-gray-800\\/70,
.bg-gray-800\\/60,
.bg-gray-800\\/50,
.bg-gray-800\\/30 {
  background-color: ${c.bgElevated} !important;
}

.hover\\:bg-gray-800:hover,
.hover\\:bg-gray-800\\/60:hover,
.hover\\:bg-gray-700:hover {
  background-color: ${c.bgHover} !important;
}

/* Border Refinement */
.border-gray-800,
.border-gray-800\\/80,
.border-gray-800\\/60,
.divide-gray-800 > :not([hidden]) ~ :not([hidden]) {
  border-color: ${c.borderSubtle} !important;
}

.border-gray-700,
.border-gray-700\\/80,
.hover\\:border-gray-700:hover {
  border-color: ${c.borderStrong} !important;
}

/* Typography Contrast */
.text-gray-100,
.text-gray-200 {
  color: ${c.textPrimary} !important;
}

.text-gray-300 {
  color: ${c.textSecondary} !important;
}

.text-gray-400,
.text-gray-500 {
  color: ${c.textMuted} !important;
}

${
  isLight
    ? `
.bg-gray-850,
.bg-gray-750 {
  background-color: ${c.bgElevated} !important;
}
.hover\\:bg-gray-900:hover,
.hover\\:bg-gray-900\\/70:hover,
.hover\\:bg-gray-900\\/60:hover,
.hover\\:bg-gray-900\\/50:hover {
  background-color: ${c.bgHover} !important;
}
.bg-orange-950\\/40 {
  background-color: ${c.accentSoft} !important;
}
/* White text on light surfaces is invisible: use primary ink instead */
.text-white {
  color: ${c.textPrimary} !important;
}
/* ...but keep white on solid colored buttons and badges */
${SOLID_BG_CLASSES.map((cls) => `.${cls}.text-white, .${cls} .text-white`).join(',\n')} {
  color: #ffffff !important;
}
.hover\\:text-white:hover,
.hover\\:text-gray-200:hover {
  color: ${c.textPrimary} !important;
}
input, textarea, select {
  color: ${c.textPrimary};
}
::placeholder {
  color: ${c.textMuted} !important;
  opacity: 0.85;
}

/* High-contrast syntax & badge colors for light / warm-paper themes */
pre.text-gray-300,
code.text-gray-300,
.font-mono.text-gray-300 {
  color: ${c.textPrimary} !important;
}
.text-sky-300,
.text-sky-400 {
  color: #075985 !important;
}
.text-cyan-300,
.text-cyan-400 {
  color: #155e75 !important;
}
.text-emerald-300,
.text-emerald-400 {
  color: #065f46 !important;
}
.text-amber-200,
.text-amber-300,
.text-amber-400,
.text-amber-500\\/90 {
  color: #92400e !important;
}
.text-purple-300,
.text-purple-400 {
  color: #5b21b6 !important;
}
.text-indigo-300,
.text-indigo-400 {
  color: #3730a3 !important;
}
.text-rose-300,
.text-rose-400 {
  color: #9f1239 !important;
}
.text-orange-300,
.text-orange-400 {
  color: ${c.accentText} !important;
}
.bg-emerald-950,
.bg-emerald-950\\/60,
.bg-emerald-950\\/40 {
  background-color: rgba(4, 120, 87, 0.1) !important;
}
.bg-rose-950,
.bg-rose-950\\/60 {
  background-color: rgba(190, 18, 60, 0.1) !important;
}
.bg-amber-950,
.bg-amber-950\\/60 {
  background-color: rgba(180, 83, 9, 0.1) !important;
}
.bg-sky-950,
.bg-sky-950\\/60 {
  background-color: rgba(3, 105, 161, 0.1) !important;
}
`
    : ''
}

/* Dynamic Accent Tokens */
.bg-orange-600 {
  background-color: ${c.accent} !important;
}
.hover\\:bg-orange-500:hover,
.hover\\:bg-orange-600:hover {
  background-color: ${c.accentHover} !important;
}
.bg-orange-500 {
  background-color: ${c.accent} !important;
}
.bg-orange-500\\/10,
.bg-orange-500\\/15,
.bg-orange-500\\/20 {
  background-color: ${c.accentSoft} !important;
}
.text-orange-400,
.text-orange-500 {
  color: ${c.accentText} !important;
}
.border-orange-500,
.border-orange-500\\/30,
.border-orange-500\\/20,
.focus\\:border-orange-500:focus {
  border-color: ${c.accent} !important;
}

/* Custom Scrollbars */
::-webkit-scrollbar {
  width: 7px;
  height: 7px;
}
::-webkit-scrollbar-track {
  background: ${c.scrollbarTrack};
}
::-webkit-scrollbar-thumb {
  background: ${c.scrollbarThumb};
  border-radius: 9999px;
}
::-webkit-scrollbar-thumb:hover {
  background: ${c.borderStrong};
}

::selection {
  background-color: ${c.accentSoft};
  color: ${c.textPrimary};
}


`;
}

export interface TabItem {
id: string;
name: string;
type?: 'request' | 'collection';
collectionId?: string;
request: ApiRequestData;
isDirty: boolean;
isLoading: boolean;
response?: ApiResponseData;
testResults?: TestResultItem[];
scriptLogs?: string[];
}

export interface OtaInfo {
hasUpdate: boolean;
currentVersion: string;
latestVersion?: string;
isOtaActive?: boolean;
releaseName?: string;
releaseNotes?: string;
publishedAt?: string;
assetName?: string;
assetUrl?: string;
assetSize?: number;
themeManifestUrl?: string;
themePackVersion?: string;
themeCount?: number;
message?: string;
}

export const DEFAULT_POSTMAN_HEADERS: KeyValueItem[] = [
{ id: 'hdr-def-1', key: 'User-Agent', value: 'PostmanRuntime/7.39.0', isEnabled: true },
{ id: 'hdr-def-2', key: 'Accept', value: '*/*', isEnabled: true },
{ id: 'hdr-def-3', key: 'Accept-Encoding', value: 'gzip, deflate, br', isEnabled: true },
{ id: 'hdr-def-4', key: 'Connection', value: 'keep-alive', isEnabled: true },
];

const DEFAULT_NEW_REQUEST: ApiRequestData = {
name: '',
method: 'GET',
url: '',
queryParams: [],
headers: [
{ id: 'hdr-def-1', key: 'User-Agent', value: 'PostmanRuntime/7.39.0', isEnabled: true },
{ id: 'hdr-def-2', key: 'Accept', value: '*/*', isEnabled: true },
{ id: 'hdr-def-3', key: 'Accept-Encoding', value: 'gzip, deflate, br', isEnabled: true },
{ id: 'hdr-def-4', key: 'Connection', value: 'keep-alive', isEnabled: true },
],
pathVars: [],
auth: { type: 'none' },
bodyType: 'none',
bodyContent: '',
settings: {
timeoutMs: 30000,
followRedirects: true,
verifySsl: true,
},
};

interface AppState {
workspaces: Workspace[];
activeWorkspaceId: string;
isWorkspaceModalOpen: boolean;
environments: Environment[];
activeEnvironmentId: string | null;
collections: Collection[];
history: any[];
tabs: TabItem[];
activeTabId: string;
isCommandPaletteOpen: boolean;
isEnvModalOpen: boolean;
isImportModalOpen: boolean;
theme: ThemeId;
availableThemes: ThemeDefinition[];
otaThemeVersion: string;
hasOtaThemes: boolean;
isSyncingThemes: boolean;
otaModalTab: 'updates' | 'themes';
splitRatio: number;
layout: 'horizontal' | 'vertical';

// Flows state
activeView: 'requests' | 'flows';
flows: Flow[];
activeFlowId: string | null;
flowReport: FlowExecutionReport | null;
isFlowRunning: boolean;

// OTA Hot Push state
otaInfo: OtaInfo | null;
isOtaModalOpen: boolean;
isApplyingOta: boolean;
setOtaModalOpen: (open: boolean, defaultTab?: 'updates' | 'themes') => void;
setOtaModalTab: (tab: 'updates' | 'themes') => void;
checkOtaUpdates: () => Promise<void>;
applyOtaUpdateAction: () => Promise<boolean>;
revertOtaAction: () => Promise<void>;
fetchOtaThemes: () => Promise<void>;
syncOtaThemesAction: (manifestUrl?: string) => Promise<{ synced: boolean; message?: string }>;
installOtaThemePackAction: (packJson: { version?: string; themes: any[] }) => Promise<{ success: boolean; error?: string }>;
revertOtaThemesAction: () => Promise<void>;

// User Authentication & Cloud Sync
currentUser: User | null;
authToken: string | null;
serverUrl: string;
isLoginModalOpen: boolean;
isTeamModalOpen: boolean;
isProfileModalOpen: boolean;
isCloudSettingsOpen: boolean;
teamUsers: User[];
accessRequests: AccessRequest[];
teamLimitRequests: TeamLimitRequest[];
isRequestsModalOpen: boolean;
setRequestsModalOpen: (open: boolean) => void;
/** Loads account and team-limit requests for whoever may see them */
fetchRequestsAction: () => Promise<void>;
submitTeamLimitRequestAction: (data: { requestedLimit: number; note?: string }) => Promise<{ success: boolean; error?: string }>;
approveTeamLimitRequestAction: (id: string, teamLimit?: number) => Promise<{ success: boolean; error?: string }>;
rejectTeamLimitRequestAction: (id: string) => Promise<{ success: boolean; error?: string }>;
syncStatus: 'idle' | 'syncing' | 'synced' | 'error';
syncMessage: string;

setServerUrl: (url: string) => void;
setLoginModalOpen: (open: boolean) => void;
setTeamModalOpen: (open: boolean) => void;
setProfileModalOpen: (open: boolean) => void;
setCloudSettingsOpen: (open: boolean) => void;
loginAction: (email: string, password: string, serverUrl?: string) => Promise<{ success: boolean; error?: string }>;
logoutAction: () => void;
refreshCurrentUser: () => Promise<void>;
fetchTeamUsersAction: () => Promise<void>;
createTeamUserAction: (data: { email: string; name: string; password: string; role?: UserRole; workspaceIds?: string[]; permissions?: Partial<UserPermissions> }) => Promise<{ success: boolean; error?: string }>;
updateTeamUserAction: (id: string, data: { name?: string; role?: UserRole; workspaceIds?: string[]; isActive?: boolean; permissions?: Partial<UserPermissions>; teamLimit?: number | null }) => Promise<{ success: boolean; error?: string }>;
deleteTeamUserAction: (id: string) => Promise<{ success: boolean; error?: string }>;
adminResetPasswordAction: (userId: string, newPassword: string) => Promise<{ success: boolean; error?: string }>;
submitAccessRequestAction: (data: { email: string; password: string; workspaceName: string; teamCount: number }) =>
Promise<{ success: boolean; error?: string }>;
fetchAccessRequestsAction: () => Promise<void>;
approveAccessRequestAction: (
id: string,
data: { name: string; workspaceName: string; teamLimit: number; permissions: Partial<UserPermissions> }
) => Promise<{ success: boolean; error?: string }>;
rejectAccessRequestAction: (id: string) => Promise<{ success: boolean; error?: string }>;
updateProfileAction: (params: { name?: string; oldPassword?: string; newPassword?: string }) => Promise<{ success: boolean; error?: string }>;
syncLocalToCloudAction: () => Promise<{ success: boolean; message: string }>;
syncCloudToLocalAction: () => Promise<{ success: boolean; message: string }>;
getUserPermissions: () => UserPermissions;

// Actions
setCommandPaletteOpen: (open: boolean) => void;
setEnvModalOpen: (open: boolean) => void;
setImportModalOpen: (open: boolean) => void;
isExportModalOpen: boolean;
setExportModalOpen: (open: boolean) => void;
exportCollectionAction: (collectionId: string) => void;
setWorkspaceModalOpen: (open: boolean) => void;
setTheme: (theme: ThemeId) => void;
setSplitRatio: (ratio: number) => void;
setLayout: (layout: 'horizontal' | 'vertical') => void;
setActiveView: (view: 'requests' | 'flows') => void;
loadInitialData: () => Promise<void>;
setActiveEnvironmentId: (id: string | null) => void;

// Workspaces actions
createWorkspace: (name: string, description?: string, parentId?: string) => Promise<Workspace | undefined>;
switchWorkspace: (workspaceId: string) => Promise<void>;
deleteWorkspace: (workspaceId: string) => Promise<void>;

// Flows actions
loadFlows: () => Promise<void>;
setActiveFlowId: (id: string | null) => void;
createFlow: (name?: string, description?: string, template?: 'blank' | 'auth_fetch' | 'create_verify') => Promise<Flow | undefined>;
saveFlow: (flow: Flow) => Promise<void>;
deleteFlow: (id: string) => Promise<void>;
runFlow: (flowId: string) => Promise<void>;
stopFlow: () => void;

openTab: (request?: Partial<ApiRequestData>, customId?: string) => void;
openCollectionTab: (collectionId: string) => void;
saveCollectionSettings: (col: Collection) => Promise<boolean>;
closeTab: (tabId: string) => void;
closeTabs: (tabIds: string[]) => void;
duplicateTab: (tabId: string) => void;
saveTabRequest: (tabId: string, collectionId?: string, folderId?: string | null) => Promise<boolean>;
closeUnsavedPreference: 'ask' | 'save' | 'discard';
setCloseUnsavedPreference: (pref: 'ask' | 'save' | 'discard') => void;
setActiveTabId: (tabId: string) => void;
updateActiveRequest: (updater: (prev: ApiRequestData) => ApiRequestData) => void;
sendRequest: (tabId?: string) => Promise<void>;
cancelRequest: (tabId?: string) => void;
saveCurrentRequest: (collectionId?: string, folderId?: string | null) => Promise<void>;
saveEnvironment: (env: Environment) => Promise<void>;
deleteEnvironment: (id: string) => Promise<void>;
loadCollections: () => Promise<void>;
createCollection: (name: string) => Promise<void>;
deleteCollection: (id: string) => Promise<void>;
renameCollection: (id: string, name: string) => Promise<void>;
addFolder: (collectionId: string, folderName: string) => Promise<void>;
renameFolder: (collectionId: string, folderId: string, name: string) => Promise<void>;
deleteFolder: (collectionId: string, folderId: string) => Promise<void>;
addRequestToCollection: (collectionId: string, folderId: string | null, name?: string) => Promise<void>;
deleteRequestFromCollection: (collectionId: string, folderId: string | null, requestId: string) => Promise<void>;
renameRequestInCollection: (collectionId: string, folderId: string | null, requestId: string, name: string) => Promise<void>;
refreshHistory: () => Promise<void>;
clearHistory: () => Promise<void>;
}

function getStoredItem(key: string, fallback: string): string {
try {
if (typeof window !== 'undefined' && window.localStorage) {
return window.localStorage.getItem(key) || fallback;
}
} catch {}
return fallback;
}

function setStoredItem(key: string, value: string): void {
try {
if (typeof window !== 'undefined' && window.localStorage) {
window.localStorage.setItem(key, value);
}
} catch {}
}

// Responses larger than this are kept in memory only, not written to localStorage.
const MAX_PERSISTED_RESPONSE_CHARS = 100_000;
let persistTabsTimer: ReturnType<typeof setTimeout> | null = null;
let pendingTabs: TabItem[] | null = null;

function serializeTabsForStorage(tabs: TabItem[]): string {
return JSON.stringify(
tabs.map((t) => {
if (t.response && (t.response.body?.length || 0) > MAX_PERSISTED_RESPONSE_CHARS) {
const { response, ...rest } = t;
return rest;
}
return t;
})
);
}

function flushPersistTabs(): void {
if (persistTabsTimer) {
clearTimeout(persistTabsTimer);
persistTabsTimer = null;
}
if (pendingTabs) {
setStoredItem('internalapi_tabs', serializeTabsForStorage(pendingTabs));
pendingTabs = null;
}
}

/**
* Persists tabs to localStorage, debounced so typing doesn't re-serialize
* every tab (and its response body) on each keystroke.
*/
function persistTabs(tabs: TabItem[]): void {
pendingTabs = tabs;
if (persistTabsTimer) clearTimeout(persistTabsTimer);
persistTabsTimer = setTimeout(flushPersistTabs, 500);
}

if (typeof window !== 'undefined') {
window.addEventListener('beforeunload', flushPersistTabs);
}

function getInitialThemesList(): ThemeDefinition[] {
const saved = getStoredItem('internalapi_ota_themes', '');
if (saved) {
try {
const parsed = JSON.parse(saved);
if (Array.isArray(parsed) && parsed.length > 0) {
const merged = new Map<string, ThemeDefinition>();
for (const t of BUILT_IN_THEMES) merged.set(t.id, t);
for (const t of parsed) {
if (t && t.id && t.colors) merged.set(t.id, t);
}
return Array.from(merged.values());
}
} catch {}
}
return BUILT_IN_THEMES;
}

/** Cloud server the desktop app links to until the user picks another one or resets to local. */
export const DEFAULT_CLOUD_URL = 'https://internalapi.onrender.com';

export function getApiBaseUrl(): string {
  let stored: string | null = null;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      stored = window.localStorage.getItem('internalapi_server_url');
    }
  } catch {}
  if (stored && stored.trim()) {
    return stored.trim().replace(/\/+$/, '');
  }
  // Never saved: a packaged desktop build defaults to the cloud server.
  // An explicit "Reset to Local" stores '' and is respected; dev builds and the website stay as they are.
  if (stored === null && import.meta.env.PROD && isLocalAppOrigin()) {
    return DEFAULT_CLOUD_URL;
  }
  return '';
}

/** True when the UI is served by the desktop's own embedded server (or local dev). */
export function isLocalAppOrigin(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname;
  return host === '127.0.0.1' || host === 'localhost' || host === '[::1]' || host === '';
}

/**
 * Accounts live on the cloud server. The website is always "linked"; the desktop
 * app is linked only once a cloud server URL has been saved. An unlinked desktop
 * runs without sign-in: no login button or popup, and no team collections.
 */
export function isCloudLinked(): boolean {
  return !isLocalAppOrigin() || Boolean(getApiBaseUrl());
}

function clearStoredSession(): void {
  setStoredItem('internalapi_auth_token', '');
  setStoredItem('internalapi_user', '');
  setStoredItem('internalapi_collections', '');
  setStoredItem('internalapi_environments', '');
}

const SIGNED_OUT_STATE = {
  currentUser: null,
  authToken: null,
  teamUsers: [],
  accessRequests: [],
  teamLimitRequests: [],
  collections: [],
  workspaces: [],
  environments: [],
  history: [],
  flows: [],
};

/** Admins delete any workspace except the default; sub admins only the ones they created. */
export function canDeleteWorkspace(user: User | null, ws?: Workspace | null): boolean {
  if (!ws || ws.isDefault) return false;
  if (!user || user.role === 'admin') return true;
  return (
    user.role === 'sub_admin' &&
    ws.ownerId === user.id &&
    resolveUserPermissions(user).canCreateWorkspaces
  );
}

export function getAuthToken(): string {
  return getStoredItem('internalapi_auth_token', '');
}

export function getInitialUser(): User | null {
  const saved = getStoredItem('internalapi_user', '');
  if (saved) {
    try {
      return JSON.parse(saved);
    } catch {}
  }
  return null;
}

export async function apiFetch(endpoint: string, options: RequestInit = {}): Promise<Response> {
const baseUrl = getApiBaseUrl();
const fullUrl = baseUrl ? `${baseUrl}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}` : endpoint;
const token = getAuthToken();
const headers = new Headers(options.headers || {});
if (token && !headers.has('Authorization')) {
headers.set('Authorization', `Bearer ${token}`);
}
return fetch(fullUrl, {
...options,
headers,
});
}

/**
* Calls the server that serves this UI (same origin), ignoring any linked cloud
* server URL. OTA updates install into the local desktop server, so the check and
* apply calls must go there — a linked cloud server (e.g. Vercel) can't install them.
*/
function localFetch(endpoint: string, options: RequestInit = {}): Promise<Response> {
return fetch(endpoint, options);
}

function getInitialTabs(): TabItem[] {
const saved = getStoredItem('internalapi_tabs', '');
if (saved) {
try {
const parsed = JSON.parse(saved);
if (Array.isArray(parsed) && parsed.length > 0) {
return parsed.map((t) => {
// If a saved tab was just the old untouched default dummy request, clean it to empty
if (t.request?.url === 'https://httpbin.org/get' && !t.isDirty) {
return {
...t,
name: '',
request: { ...DEFAULT_NEW_REQUEST },
isLoading: false,
};
}
return { ...t, isLoading: false };
});
}
} catch {}
}
return [
{
id: 'tab-1',
name: '',
request: { ...DEFAULT_NEW_REQUEST },
isDirty: false,
isLoading: false,
},
];
}

function getInitialCollections(): Collection[] {
const token = getAuthToken();
if (!token) return [];
const saved = getStoredItem('internalapi_collections', '');
if (saved) {
try {
const parsed = JSON.parse(saved);
if (Array.isArray(parsed)) {
return parsed.filter(
(c: any) =>
c &&
typeof c === 'object' &&
c.id &&
typeof c.id === 'string' &&
c.name &&
typeof c.name === 'string' &&
!c.error &&
!c.statusCode
);
}
} catch {}
}
return [];
}

function getInitialEnvironments(): Environment[] {
const token = getAuthToken();
if (!token) return [];
const saved = getStoredItem('internalapi_environments', '');
if (saved) {
try {
const parsed = JSON.parse(saved);
if (Array.isArray(parsed)) return parsed;
} catch {}
}
return [];
}

const initialTabs = getInitialTabs();
const initialActiveTabId = getStoredItem('internalapi_active_tab_id', initialTabs[0]?.id || 'tab-1');
const initialThemes = getInitialThemesList();
const initialThemeId = getStoredItem('internalapi_theme', 'dark') as ThemeId;

// Apply initial theme immediately to avoid flash of unstyled content
const initialThemeDef = initialThemes.find((t) => t.id === initialThemeId) || initialThemes[0];
if (initialThemeDef) {
applyDynamicThemeStyles(initialThemeDef);
}

// In-flight request abort controllers per tab
const inFlightControllers = new Map<string, AbortController>();

function notifySyncChannel() {
if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
try {
const ch = new BroadcastChannel('internalapi_sync');
ch.postMessage({ type: 'sync_collections', timestamp: Date.now() });
ch.close();
} catch (_) {}
}
}

export const useAppStore = create<AppState>((set, get) => ({
workspaces: [],
activeWorkspaceId: getStoredItem('internalapi_active_workspace_id', 'ws-default-company'),
isWorkspaceModalOpen: false,
environments: getInitialEnvironments(),
activeEnvironmentId: 'env-development',
collections: getInitialCollections(),
history: [],
tabs: initialTabs,
activeTabId: initialActiveTabId,
isCommandPaletteOpen: false,
isEnvModalOpen: false,
isImportModalOpen: false,
theme: initialThemeId,
availableThemes: initialThemes,
otaThemeVersion: getStoredItem('internalapi_ota_theme_version', '1.3.0'),
hasOtaThemes: getStoredItem('internalapi_has_ota_themes', 'false') === 'true',
isSyncingThemes: false,
otaModalTab: 'themes',
splitRatio: parseFloat(getStoredItem('internalapi_split_ratio', '50')),
layout: (getStoredItem('internalapi_layout', 'horizontal') as any),
closeUnsavedPreference: ((getStoredItem('internalapi_close_unsaved_pref', 'ask') as any) || 'ask'),
setCloseUnsavedPreference: (pref: 'ask' | 'save' | 'discard') => {
setStoredItem('internalapi_close_unsaved_pref', pref);
set({ closeUnsavedPreference: pref });
},

// Flows state
activeView: 'requests',
flows: [],
activeFlowId: null,
flowReport: null,
isFlowRunning: false,

// OTA state
otaInfo: null,
isOtaModalOpen: false,
isApplyingOta: false,
setOtaModalOpen: (open, defaultTab) =>
set((state) => ({
isOtaModalOpen: open,
otaModalTab: defaultTab || state.otaModalTab,
})),
setOtaModalTab: (tab) => set({ otaModalTab: tab }),

// User Authentication & Cloud Sync
currentUser: getInitialUser(),
authToken: getAuthToken() || null,
serverUrl: getApiBaseUrl(),
isLoginModalOpen: false,
isTeamModalOpen: false,
isCloudSettingsOpen: false,
isProfileModalOpen: false,
teamUsers: [],
accessRequests: [],
teamLimitRequests: [],
isRequestsModalOpen: false,
setRequestsModalOpen: (open: boolean) => set({ isRequestsModalOpen: open }),

fetchRequestsAction: async () => {
const user = get().currentUser;
if (!user || !getAuthToken()) return;
if (user.role !== 'admin' && user.role !== 'sub_admin') return;
try {
if (user.role === 'admin') await get().fetchAccessRequestsAction();
const res = await apiFetch('/api/team-limit-requests');
if (!res.ok) return;
const list = await res.json();
if (Array.isArray(list) && JSON.stringify(list) !== JSON.stringify(get().teamLimitRequests)) {
set({ teamLimitRequests: list });
}
} catch (e) {
console.error('Failed to fetch requests:', e);
}
},

submitTeamLimitRequestAction: async (data) => {
try {
const res = await apiFetch('/api/team-limit-requests', {
method: 'POST',
headers: { 'Content-Type': 'application/json' },
body: JSON.stringify(data),
});
const body = await res.json().catch(() => ({}));
if (!res.ok) {
return { success: false, error: body.message || body.error || 'Failed to send request' };
}
await get().fetchRequestsAction();
return { success: true };
} catch (err: any) {
return { success: false, error: err.message || 'Network error sending request' };
}
},

approveTeamLimitRequestAction: async (id, teamLimit) => {
try {
const res = await apiFetch(`/api/team-limit-requests/${id}/approve`, {
method: 'POST',
headers: { 'Content-Type': 'application/json' },
body: JSON.stringify(teamLimit !== undefined ? { teamLimit } : {}),
});
const body = await res.json().catch(() => ({}));
if (!res.ok) {
return { success: false, error: body.message || body.error || 'Failed to approve request' };
}
await Promise.all([get().fetchRequestsAction(), get().fetchTeamUsersAction()]);
return { success: true };
} catch (err: any) {
return { success: false, error: err.message || 'Network error approving request' };
}
},

rejectTeamLimitRequestAction: async (id) => {
try {
const res = await apiFetch(`/api/team-limit-requests/${id}/reject`, { method: 'POST' });
const body = await res.json().catch(() => ({}));
if (!res.ok) {
return { success: false, error: body.message || body.error || 'Failed to reject request' };
}
await get().fetchRequestsAction();
return { success: true };
} catch (err: any) {
return { success: false, error: err.message || 'Network error rejecting request' };
}
},

syncStatus: 'idle',
syncMessage: '',

setServerUrl: (url: string) => {
  const clean = url.trim().replace(/\/+$/, '');
  setStoredItem('internalapi_server_url', clean);
  set({ serverUrl: clean });
  if (!isCloudLinked()) {
    // Unlinked from the cloud: drop the cloud session and its data, no login prompt
    clearStoredSession();
    set({ ...SIGNED_OUT_STATE, isLoginModalOpen: false });
  } else if (!getAuthToken()) {
    set({ isLoginModalOpen: true });
  }
},
setLoginModalOpen: (open: boolean) => set({ isLoginModalOpen: open }),
setTeamModalOpen: (open: boolean) => set({ isTeamModalOpen: open }),
setProfileModalOpen: (open: boolean) => set({ isProfileModalOpen: open }),
setCloudSettingsOpen: (open: boolean) => set({ isCloudSettingsOpen: open }),

loginAction: async (email, password, customServerUrl) => {
  try {
    const targetBase = customServerUrl !== undefined
      ? customServerUrl.trim().replace(/\/+$/, '')
      : get().serverUrl.trim().replace(/\/+$/, '');

  if (customServerUrl !== undefined) {
    set({ serverUrl: targetBase });
    setStoredItem('internalapi_server_url', targetBase);
  }

  const url = targetBase ? `${targetBase}/api/auth/login` : '/api/auth/login';
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });

  const data = await res.json();
  if (!res.ok) {
    return { success: false, error: data.message || data.error || 'Login failed' };
  }

  const { token, user } = data;
  setStoredItem('internalapi_auth_token', token);
  setStoredItem('internalapi_user', JSON.stringify(user));
  set({
    currentUser: user,
    authToken: token,
    isLoginModalOpen: false,
  });

  // Reload workspaces, collections, environments from server
  await get().loadInitialData();

  return { success: true };
} catch (err: any) {
  return { success: false, error: err.message || 'Network error connecting to server' };
}


},

logoutAction: () => {
clearStoredSession();
set({ ...SIGNED_OUT_STATE, isLoginModalOpen: isCloudLinked() });
},

refreshCurrentUser: async () => {
if (!getAuthToken()) return;
try {
const res = await apiFetch('/api/auth/me');
if (res.status === 401) {
// Session expired or revoked on the server
clearStoredSession();
set({ ...SIGNED_OUT_STATE, isLoginModalOpen: isCloudLinked() });
return;
}
if (!res.ok) return;
const fresh = await res.json();
if (!fresh || !fresh.id) return;
const serialized = JSON.stringify(fresh);
if (serialized === JSON.stringify(get().currentUser)) return;
setStoredItem('internalapi_user', serialized);
set({ currentUser: fresh });
} catch {
// Offline or server unreachable: keep the cached profile
}
},

fetchTeamUsersAction: async () => {
try {
const res = await apiFetch('/api/users');
if (res.ok) {
const users = await res.json();
if (Array.isArray(users)) {
set({ teamUsers: users });
}
}
} catch (e) {
console.error('Failed to fetch team users:', e);
}
},

createTeamUserAction: async (userData) => {
try {
const res = await apiFetch('/api/users', {
method: 'POST',
headers: { 'Content-Type': 'application/json' },
body: JSON.stringify(userData),
});
const data = await res.json();
if (!res.ok) {
return { success: false, error: data.message || data.error || 'Failed to create user' };
}
await get().fetchTeamUsersAction();
return { success: true };
} catch (err: any) {
return { success: false, error: err.message || 'Network error creating user' };
}
},

updateTeamUserAction: async (id, userData) => {
try {
const res = await apiFetch(`/api/users/${id}`, {
method: 'PATCH',
headers: { 'Content-Type': 'application/json' },
body: JSON.stringify(userData),
});
const data = await res.json();
if (!res.ok) {
return { success: false, error: data.message || data.error || 'Failed to update user' };
}
if (get().currentUser?.id === id) {
const updatedCurrent = { ...get().currentUser!, ...data };
setStoredItem('internalapi_user', JSON.stringify(updatedCurrent));
set({ currentUser: updatedCurrent });
}
await get().fetchTeamUsersAction();
return { success: true };
} catch (err: any) {
return { success: false, error: err.message || 'Network error updating user' };
}
},

deleteTeamUserAction: async (id) => {
try {
const res = await apiFetch(`/api/users/${id}`, {
method: 'DELETE',
});
const data = await res.json();
if (!res.ok) {
return { success: false, error: data.message || data.error || 'Failed to delete user' };
}
await get().fetchTeamUsersAction();
return { success: true };
} catch (err: any) {
return { success: false, error: err.message || 'Network error deleting user' };
}
},

submitAccessRequestAction: async (data) => {
try {
const res = await apiFetch('/api/access-requests', {
method: 'POST',
headers: { 'Content-Type': 'application/json' },
body: JSON.stringify(data),
});
const body = await res.json().catch(() => ({}));
if (!res.ok) {
return { success: false, error: body.message || body.error || 'Failed to send request' };
}
return { success: true };
} catch (err: any) {
return { success: false, error: err.message || 'Network error sending request' };
}
},

fetchAccessRequestsAction: async () => {
try {
const res = await apiFetch('/api/access-requests');
if (!res.ok) return;
const list = await res.json();
if (Array.isArray(list) && JSON.stringify(list) !== JSON.stringify(get().accessRequests)) {
set({ accessRequests: list });
}
} catch (e) {
console.error('Failed to fetch access requests:', e);
}
},

approveAccessRequestAction: async (id, data) => {
try {
const res = await apiFetch(`/api/access-requests/${id}/approve`, {
method: 'POST',
headers: { 'Content-Type': 'application/json' },
body: JSON.stringify(data),
});
const body = await res.json().catch(() => ({}));
if (!res.ok) {
return { success: false, error: body.message || body.error || 'Failed to approve request' };
}
// A workspace and a user were created: refresh all three lists
if (body.workspace?.id && !get().workspaces.some((w) => w.id === body.workspace.id)) {
set((state) => ({ workspaces: [...state.workspaces, body.workspace] }));
}
await Promise.all([get().fetchTeamUsersAction(), get().fetchAccessRequestsAction()]);
return { success: true };
} catch (err: any) {
return { success: false, error: err.message || 'Network error approving request' };
}
},

rejectAccessRequestAction: async (id) => {
try {
const res = await apiFetch(`/api/access-requests/${id}/reject`, { method: 'POST' });
const body = await res.json().catch(() => ({}));
if (!res.ok) {
return { success: false, error: body.message || body.error || 'Failed to reject request' };
}
await get().fetchAccessRequestsAction();
return { success: true };
} catch (err: any) {
return { success: false, error: err.message || 'Network error rejecting request' };
}
},

adminResetPasswordAction: async (userId, newPassword) => {
try {
const res = await apiFetch(`/api/users/${userId}/reset-password`, {
method: 'POST',
headers: { 'Content-Type': 'application/json' },
body: JSON.stringify({ newPassword }),
});
const data = await res.json();
if (!res.ok) {
return { success: false, error: data.message || data.error || 'Failed to reset password' };
}
return { success: true };
} catch (err: any) {
return { success: false, error: err.message || 'Network error resetting password' };
}
},

updateProfileAction: async (params) => {
try {
const res = await apiFetch('/api/auth/profile', {
method: 'PATCH',
headers: { 'Content-Type': 'application/json' },
body: JSON.stringify(params),
});
const data = await res.json();
if (!res.ok) {
return { success: false, error: data.message || data.error || 'Failed to update profile' };
}
if (data.token) {
setStoredItem('internalapi_auth_token', data.token);
set({ authToken: data.token });
}
if (data.user) {
setStoredItem('internalapi_user', JSON.stringify(data.user));
set({ currentUser: data.user });
}
return { success: true };
} catch (err: any) {
return { success: false, error: err.message || 'Network error updating profile' };
}
},

syncLocalToCloudAction: async () => {
set({ syncStatus: 'syncing', syncMessage: 'Uploading collections to cloud...' });
try {
const { collections, environments } = get();
for (const col of collections) {
await apiFetch('/api/collections', {
method: 'POST',
headers: { 'Content-Type': 'application/json' },
body: JSON.stringify(col),
});
}
for (const env of environments) {
await apiFetch('/api/environments', {
method: 'POST',
headers: { 'Content-Type': 'application/json' },
body: JSON.stringify(env),
});
}
set({ syncStatus: 'synced', syncMessage: 'Successfully synced local data to cloud!' });
return { success: true, message: `Synced ${collections.length} collections and ${environments.length} environments to cloud.` };
} catch (err: any) {
set({ syncStatus: 'error', syncMessage: err.message || 'Sync failed' });
return { success: false, message: err.message || 'Sync failed' };
}
},

syncCloudToLocalAction: async () => {
set({ syncStatus: 'syncing', syncMessage: 'Downloading collections from cloud...' });
try {
await get().loadInitialData();
set({ syncStatus: 'synced', syncMessage: 'Local workspace updated from cloud!' });
return { success: true, message: 'Successfully updated local workspace from cloud.' };
} catch (err: any) {
set({ syncStatus: 'error', syncMessage: err.message || 'Sync failed' });
return { success: false, message: err.message || 'Sync failed' };
}
},

getUserPermissions: () => {
return resolveUserPermissions(get().currentUser);
},

checkOtaUpdates: async () => {
try {
const res = await localFetch('/api/ota/check');
if (res.ok) {
const data = await res.json();
set({ otaInfo: data });
}
} catch (_) {}
},

applyOtaUpdateAction: async () => {
const ota = get().otaInfo;
if (!ota?.assetUrl || !ota?.latestVersion) return false;
set({ isApplyingOta: true });
try {
const res = await localFetch('/api/ota/apply', {
method: 'POST',
headers: { 'Content-Type': 'application/json' },
body: JSON.stringify({
assetUrl: ota.assetUrl,
latestVersion: ota.latestVersion,
}),
});
const data = await res.json();
if (!res.ok) throw new Error(data.message || 'Failed to apply update');
await get().fetchOtaThemes();
return true;
} catch (err: any) {
alert(`Update failed: ${err.message}`);
return false;
} finally {
set({ isApplyingOta: false });
}
},

revertOtaAction: async () => {
if (!confirm('Revert UI to the factory bundled version?')) return;
try {
await localFetch('/api/ota/revert', { method: 'POST' });
window.location.reload();
} catch (err: any) {
alert(`Revert failed: ${err.message}`);
}
},

fetchOtaThemes: async () => {
try {
const res = await localFetch('/api/ota/themes');
if (!res.ok) return;
const manifest = await res.json();
if (manifest && Array.isArray(manifest.themes) && manifest.themes.length > 0) {
const mergedMap = new Map<string, ThemeDefinition>();
for (const t of BUILT_IN_THEMES) mergedMap.set(t.id, t);
for (const t of manifest.themes) {
if (t && t.id && t.colors) mergedMap.set(t.id, t);
}
const mergedList = Array.from(mergedMap.values());
setStoredItem('internalapi_ota_themes', JSON.stringify(mergedList));
setStoredItem('internalapi_ota_theme_version', manifest.version || '1.3.0');
setStoredItem('internalapi_has_ota_themes', String(Boolean(manifest.hasOtaThemes)));

    const currentThemeId = get().theme;
    const activeThemeDef = mergedList.find((t) => t.id === currentThemeId) || mergedList[0];
    if (activeThemeDef) {
      applyDynamicThemeStyles(activeThemeDef);
    }

    set({
      availableThemes: mergedList,
      otaThemeVersion: manifest.version || '1.3.0',
      hasOtaThemes: Boolean(manifest.hasOtaThemes),
    });
  }
} catch (_) {}


},

syncOtaThemesAction: async (manifestUrl) => {
set({ isSyncingThemes: true });
try {
const res = await localFetch('/api/ota/themes/sync', {
method: 'POST',
headers: { 'Content-Type': 'application/json' },
body: JSON.stringify(manifestUrl ? { manifestUrl } : {}),
});
const data = await res.json();
await get().fetchOtaThemes();
return {
synced: Boolean(data.synced),
message: data.message,
};
} catch (err: any) {
return {
synced: false,
message: err.message || 'Failed to sync OTA themes',
};
} finally {
set({ isSyncingThemes: false });
}
},

installOtaThemePackAction: async (packJson) => {
set({ isSyncingThemes: true });
try {
const res = await localFetch('/api/ota/themes/apply', {
method: 'POST',
headers: { 'Content-Type': 'application/json' },
body: JSON.stringify(packJson),
});
const data = await res.json();
if (!res.ok) {
return { success: false, error: data.message || data.error || 'Invalid OTA theme pack' };
}
await get().fetchOtaThemes();
// Auto-preview the first newly pushed theme
if (Array.isArray(packJson.themes) && packJson.themes[0]?.id) {
const pushedId = String(packJson.themes[0].id).trim().toLowerCase().replace(/[^a-z0-9-_]/g, '-');
get().setTheme(pushedId);
}
return { success: true };
} catch (err: any) {
return { success: false, error: err.message || 'Failed to install OTA theme pack' };
} finally {
set({ isSyncingThemes: false });
}
},

revertOtaThemesAction: async () => {
try {
await localFetch('/api/ota/themes/revert', { method: 'POST' });
setStoredItem('internalapi_ota_themes', '');
setStoredItem('internalapi_has_ota_themes', 'false');
const fallbackTheme = BUILT_IN_THEMES.find((t) => t.id === get().theme) || BUILT_IN_THEMES[0];
applyDynamicThemeStyles(fallbackTheme);
set({
availableThemes: BUILT_IN_THEMES,
hasOtaThemes: false,
otaThemeVersion: '1.3.0',
theme: fallbackTheme.id,
});
} catch (err: any) {
alert(`Failed to revert OTA themes: ${err.message}`);
}
},

setCommandPaletteOpen: (open) => set({ isCommandPaletteOpen: open }),
setEnvModalOpen: (open) => set({ isEnvModalOpen: open }),
setImportModalOpen: (open) => set({ isImportModalOpen: open }),
isExportModalOpen: false,
setExportModalOpen: (open) => set({ isExportModalOpen: open }),
exportCollectionAction: (collectionId) => {
const col = get().collections.find((c) => c.id === collectionId);
if (col) {
downloadCollectionAsJson(col);
}
},
setWorkspaceModalOpen: (open) => set({ isWorkspaceModalOpen: open }),
setActiveView: (view) => set({ activeView: view }),
setActiveFlowId: (id) => set({ activeFlowId: id, activeView: id ? 'flows' : get().activeView }),
setTheme: (theme) => {
setStoredItem('internalapi_theme', theme);
const allThemes = get().availableThemes;
const targetDef = allThemes.find((t) => t.id === theme) || BUILT_IN_THEMES.find((t) => t.id === theme);
if (targetDef) {
applyDynamicThemeStyles(targetDef);
} else if (typeof document !== 'undefined') {
document.documentElement.className = `theme-${theme}`;
}
set({ theme });
},
setSplitRatio: (ratio) => {
setStoredItem('internalapi_split_ratio', String(ratio));
set({ splitRatio: ratio });
},
setLayout: (layout) => {
setStoredItem('internalapi_layout', layout);
set({ layout });
},

loadInitialData: async () => {
try {
// Load OTA themes early so even login screen gets latest OTA theme tokens
get().fetchOtaThemes();

  const token = getAuthToken();
  if (!token) {
    set({
      collections: [],
      workspaces: [],
      environments: [],
      history: [],
      flows: [],
      // An unlinked desktop app has nobody to sign in to: stay quiet
      isLoginModalOpen: isCloudLinked(),
    });
    // UI and theme updates still arrive without an account
    get().checkOtaUpdates();
    return;
  }

  // Refresh role and permissions: the cached profile from sign-in can be stale
  await get().refreshCurrentUser();
  if (!getAuthToken()) return;

  // 1. Fetch workspaces first to know what workspaces user is linked to
  const wsRes = await apiFetch('/api/workspaces').then((r) => r.json()).catch(() => []);
  const workspaces: Workspace[] = Array.isArray(wsRes) ? wsRes : [];

  let activeWs = get().activeWorkspaceId;
  if (workspaces.length > 0) {
    if (!workspaces.some((w) => w.id === activeWs)) {
      activeWs = workspaces[0].id;
      setStoredItem('internalapi_active_workspace_id', activeWs);
    }
  } else {
    activeWs = '';
    setStoredItem('internalapi_active_workspace_id', '');
  }

  // 2. Fetch environments, collections, history, and flows for the authorized active workspace
  const [envRes, colRes, histRes, flowRes] = await Promise.all([
    activeWs ? apiFetch(`/api/environments?workspaceId=${activeWs}`).then((r) => r.json()).catch(() => []) : Promise.resolve([]),
    activeWs ? apiFetch(`/api/collections?workspaceId=${activeWs}`).then((r) => r.json()).catch(() => []) : Promise.resolve([]),
    activeWs ? apiFetch(`/api/history?workspaceId=${activeWs}`).then((r) => r.json()).catch(() => []) : Promise.resolve([]),
    activeWs ? apiFetch(`/api/flows?workspaceId=${activeWs}`).then((r) => r.json()).catch(() => []) : Promise.resolve([]),
  ]);

  const environments = Array.isArray(envRes) ? envRes : [];
  const collections = Array.isArray(colRes) ? colRes : [];
  const history = Array.isArray(histRes) ? histRes : [];
  const flows = Array.isArray(flowRes) ? flowRes : [];

  const storedEnvId = getStoredItem('internalapi_active_env_id', '');
  let initialEnvId: string | null = null;
  if (storedEnvId === '' || storedEnvId === 'none') {
    initialEnvId = null;
  } else if (storedEnvId && environments.some((e) => e.id === storedEnvId)) {
    initialEnvId = storedEnvId;
  } else if (environments.length > 0) {
    initialEnvId = environments[0].id;
  }

  set({
    workspaces,
    activeWorkspaceId: activeWs,
    environments,
    collections,
    history,
    flows,
    activeEnvironmentId: initialEnvId,
  });

  setStoredItem('internalapi_collections', JSON.stringify(collections));
  setStoredItem('internalapi_environments', JSON.stringify(environments));

  // Pending requests drive the notification count in the navbar
  void get().fetchRequestsAction();

  // Trigger background OTA check for lightweight UI & theme updates
  get().checkOtaUpdates();
} catch (e) {
  console.error('Failed to load initial data:', e);
}


},

setActiveEnvironmentId: (id) => {
set({ activeEnvironmentId: id });
setStoredItem('internalapi_active_env_id', id || '');
get().loadCollections();
},

loadCollections: async () => {
if (!getAuthToken()) return;
// Pick up permission changes made by an admin since sign-in
void get().refreshCurrentUser();
// Keeps the pending-request notification count current
void get().fetchRequestsAction();
const { activeWorkspaceId, activeEnvironmentId } = get();
const envParam = activeEnvironmentId ? `&environmentId=${activeEnvironmentId}` : '';
try {
const res = await apiFetch(`/api/collections?workspaceId=${activeWorkspaceId}${envParam}`);
if (!res.ok) return;
const data = await res.json();
if (Array.isArray(data)) {
const valid = data.filter(
(c: any) =>
c &&
typeof c === 'object' &&
c.id &&
typeof c.id === 'string' &&
c.name &&
typeof c.name === 'string' &&
!c.error &&
!c.statusCode
);
// Skip the update when nothing changed, so background syncs don't
// re-render every consumer with fresh object references.
const serialized = JSON.stringify(valid);
if (serialized === JSON.stringify(get().collections)) return;
set({ collections: valid });
setStoredItem('internalapi_collections', serialized);
}
} catch (e) {
console.error('Failed to load collections:', e);
}
},

openTab: (partialRequest, customId) => {
const tabs = get().tabs;
const tabId = customId || `tab-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;

// If already open, switch to it
const existing = tabs.find((t) => t.id === tabId);
if (existing) {
  set({ activeTabId: tabId });
  setStoredItem('internalapi_active_tab_id', tabId);
  return;
}

const newReq: ApiRequestData = {
  ...DEFAULT_NEW_REQUEST,
  ...partialRequest,
};

const nextTabs: TabItem[] = [
  ...tabs,
  {
    id: tabId,
    name: newReq.name || '',
    request: newReq,
    isDirty: false,
    isLoading: false,
  },
];

set({
  tabs: nextTabs,
  activeTabId: tabId,
});
persistTabs(nextTabs);
setStoredItem('internalapi_active_tab_id', tabId);


},

openCollectionTab: (collectionId: string) => {
const { tabs, collections } = get();
const col = collections.find((c) => c.id === collectionId);
if (!col) return;

const existingTab = tabs.find((t) => t.type === 'collection' && t.collectionId === collectionId);
if (existingTab) {
  set({ activeTabId: existingTab.id });
  setStoredItem('internalapi_active_tab_id', existingTab.id);
  return;
}

const tabId = `col-tab-${collectionId}`;
const newTab: TabItem = {
  id: tabId,
  name: col.name,
  type: 'collection',
  collectionId: col.id,
  request: { ...DEFAULT_NEW_REQUEST, name: col.name, collectionId: col.id },
  isDirty: false,
  isLoading: false,
};

const nextTabs = [...tabs, newTab];
set({ tabs: nextTabs, activeTabId: tabId });
persistTabs(nextTabs);
setStoredItem('internalapi_active_tab_id', tabId);


},

saveCollectionSettings: async (col: Collection) => {
const { collections, tabs, getUserPermissions } = get();
const perms = getUserPermissions();
if (!perms.canEdit) {
alert('Action blocked: you do not have permission to edit collections.');
return false;
}

try {
  const res = await apiFetch('/api/collections', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(col),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(err || 'Failed to save collection');
  }

  const saved: Collection = await res.json();
  const updatedCols = collections.map((c) => (c.id === saved.id ? saved : c));

  // Update tab dirty state and name
  const updatedTabs = tabs.map((t) => {
    if (t.type === 'collection' && t.collectionId === saved.id) {
      return { ...t, name: saved.name, isDirty: false };
    }
    return t;
  });

  set({ collections: updatedCols, tabs: updatedTabs });
  setStoredItem('internalapi_collections', JSON.stringify(updatedCols));
  persistTabs(updatedTabs);
  return true;
} catch (err: any) {
  console.error('Failed to save collection:', err);
  alert(err.message || 'Failed to save collection');
  return false;
}


},

closeTab: (tabId) => {
const { tabs, activeTabId } = get();
if (tabs.length === 1) {
const resetTabs = [
{
id: `tab-${Date.now()}`,
name: '',
request: { ...DEFAULT_NEW_REQUEST },
isDirty: false,
isLoading: false,
},
];
set({ tabs: resetTabs, activeTabId: resetTabs[0].id });
persistTabs(resetTabs);
setStoredItem('internalapi_active_tab_id', resetTabs[0].id);
return;
}

const filtered = tabs.filter((t) => t.id !== tabId);
let nextActive = activeTabId;
if (activeTabId === tabId) {
  const idx = tabs.findIndex((t) => t.id === tabId);
  nextActive = (filtered[idx] || filtered[filtered.length - 1]).id;
}

set({ tabs: filtered, activeTabId: nextActive });
persistTabs(filtered);
setStoredItem('internalapi_active_tab_id', nextActive);


},

closeTabs: (tabIds: string[]) => {
const { tabs, activeTabId } = get();
const toCloseSet = new Set(tabIds);
const filtered = tabs.filter((t) => !toCloseSet.has(t.id));

if (filtered.length === 0) {
  const resetTabs = [
    {
      id: `tab-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      name: '',
      request: { ...DEFAULT_NEW_REQUEST },
      isDirty: false,
      isLoading: false,
    },
  ];
  set({ tabs: resetTabs, activeTabId: resetTabs[0].id });
  persistTabs(resetTabs);
  setStoredItem('internalapi_active_tab_id', resetTabs[0].id);
  return;
}

let nextActive = activeTabId;
if (toCloseSet.has(activeTabId)) {
  nextActive = filtered[0].id;
}

set({ tabs: filtered, activeTabId: nextActive });
persistTabs(filtered);
setStoredItem('internalapi_active_tab_id', nextActive);


},

duplicateTab: (tabId: string) => {
const { tabs } = get();
const sourceTab = tabs.find((t) => t.id === tabId);
if (!sourceTab) return;
const newTabId = `tab-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
const duplicatedTab = {
id: newTabId,
name: sourceTab.name ? `${sourceTab.name} (Copy)` : 'Untitled Request (Copy)',
request: {
...sourceTab.request,
id: undefined,
name: sourceTab.request.name ? `${sourceTab.request.name} (Copy)` : 'Untitled Request (Copy)',
},
isDirty: true,
isLoading: false,
};
const idx = tabs.findIndex((t) => t.id === tabId);
const nextTabs = [...tabs];
nextTabs.splice(idx + 1, 0, duplicatedTab);
set({ tabs: nextTabs, activeTabId: newTabId });
persistTabs(nextTabs);
setStoredItem('internalapi_active_tab_id', newTabId);
},

setActiveTabId: (tabId) => {
set({ activeTabId: tabId });
setStoredItem('internalapi_active_tab_id', tabId);
},

updateActiveRequest: (updater) => {
const { tabs, activeTabId } = get();
const updatedTabs = tabs.map((tab) => {
if (tab.id === activeTabId) {
const updated = updater(tab.request);
return {
...tab,
request: updated,
name: updated.name,
isDirty: true,
};
}
return tab;
});

set({ tabs: updatedTabs });
persistTabs(updatedTabs);


},

cancelRequest: (targetTabId) => {
const tabId = targetTabId || get().activeTabId;
const controller = inFlightControllers.get(tabId);
if (controller) {
try {
controller.abort();
} catch (_) {}
inFlightControllers.delete(tabId);
}
set((state) => ({
tabs: state.tabs.map((t) =>
t.id === tabId
? {
...t,
isLoading: false,
response: {
status: 0,
statusText: 'Canceled',
headers: {},
cookies: [],
body: 'Request canceled by user.',
size: 0,
time: 0,
},
}
: t
),
}));
},

sendRequest: async (targetTabId) => {
const { tabs, activeTabId, activeEnvironmentId, activeWorkspaceId, environments, collections, saveEnvironment, saveCollectionSettings } = get();
const tabId = targetTabId || activeTabId;
const tab = tabs.find((t) => t.id === tabId);
if (!tab) return;

// Do not attempt to send if URL is empty or whitespace
if (!tab.request?.url || !tab.request.url.trim()) {
  return;
}

// Abort any existing in-flight request for this tab
const existingController = inFlightControllers.get(tabId);
if (existingController) {
  try {
    existingController.abort();
  } catch (_) {}
}
const controller = new AbortController();
inFlightControllers.set(tabId, controller);

// Set loading
set({
  tabs: tabs.map((t) => (t.id === tabId ? { ...t, isLoading: true, testResults: undefined } : t)),
});

const activeEnv = environments.find((e) => e.id === activeEnvironmentId);
const envVars: Record<string, string> = {};
if (activeEnv) {
  for (const v of activeEnv.variables) {
    if (v.isEnabled !== false && v.key) envVars[v.key] = v.value ?? '';
  }
}

// Resolve parent collection (for collection pre/post script, collection variables, inherited auth)
const parentCol = tab.request.collectionId ? collections.find((c) => c.id === tab.request.collectionId) : undefined;
const colVars: Record<string, string> = {};
if (parentCol) {
  if (Array.isArray(parentCol.collectionVariables)) {
    for (const cv of parentCol.collectionVariables) {
      if (cv.isEnabled !== false && cv.key) {
        colVars[cv.key] =
          cv.currentValue !== undefined && cv.currentValue !== ''
            ? cv.currentValue
            : (cv.value ?? '');
      }
    }
  } else if (parentCol.variables) {
    for (const [k, v] of Object.entries(parentCol.variables)) {
      colVars[k] = String(v);
    }
  }
}

const applyEnvMutations = (mutations?: Record<string, unknown>) => {
  if (!mutations || Object.keys(mutations).length === 0) return;
  for (const [k, val] of Object.entries(mutations)) {
    envVars[k] = String(val);
  }
  const latestEnv = get().environments.find((e) => e.id === activeEnvironmentId);
  if (!latestEnv) return;
  const updatedVars = [...latestEnv.variables];
  for (const [k, val] of Object.entries(mutations)) {
    const strVal = String(val);
    const idx = updatedVars.findIndex((v) => v.key === k);
    if (idx >= 0) {
      updatedVars[idx] = { ...updatedVars[idx], value: strVal };
    } else {
      updatedVars.push({
        id: `v-${Date.now()}-${k}`,
        key: k,
        value: strVal,
        isSecret: false,
        isEnabled: true,
      });
    }
  }
  saveEnvironment({ ...latestEnv, variables: updatedVars });
};

const applyColMutations = (mutations?: Record<string, unknown>) => {
  if (!mutations || Object.keys(mutations).length === 0) return;
  for (const [k, val] of Object.entries(mutations)) {
    colVars[k] = String(val);
  }
  if (!parentCol) return;
  const latestCol = get().collections.find((c) => c.id === parentCol.id) || parentCol;
  const currentVars: CollectionVariable[] = Array.isArray(latestCol.collectionVariables)
    ? [...latestCol.collectionVariables]
    : [];
  for (const [k, val] of Object.entries(mutations)) {
    const strVal = String(val);
    const idx = currentVars.findIndex((v) => v.key === k);
    if (idx >= 0) {
      currentVars[idx] = { ...currentVars[idx], currentValue: strVal };
    } else {
      currentVars.push({
        id: `v-${Date.now()}-${k}`,
        key: k,
        value: strVal,
        currentValue: strVal,
        isSecret: false,
        isEnabled: true,
      });
    }
  }
  saveCollectionSettings({ ...latestCol, collectionVariables: currentVars });
};

const requestHeaders = (tab.request.headers || []).reduce((acc, h) => {
  if (h.isEnabled && h.key) acc[h.key] = h.value;
  return acc;
}, {} as Record<string, string>);

// 1a. Run Collection Pre-request Script first if defined
if (parentCol?.preScript) {
  const colPreResult = executeScript(parentCol.preScript, {
    environment: { ...envVars },
    variables: {},
    collectionVariables: { ...colVars },
    request: {
      url: tab.request.url,
      method: tab.request.method,
      headers: requestHeaders,
      body: tab.request.bodyContent,
    },
  });
  applyEnvMutations(colPreResult.environmentMutations);
  applyColMutations(colPreResult.collectionMutations);
}

// 1b. Run Request Pre-request Script if defined
if (tab.request.preScript) {
  const preResult = executeScript(tab.request.preScript, {
    environment: { ...envVars },
    variables: {},
    collectionVariables: { ...colVars },
    request: {
      url: tab.request.url,
      method: tab.request.method,
      headers: requestHeaders,
      body: tab.request.bodyContent,
    },
  });
  applyEnvMutations(preResult.environmentMutations);
  applyColMutations(preResult.collectionMutations);
}

// 1c. Resolve inherited auth if requested
let effectiveRequest = { ...tab.request };
if ((!effectiveRequest.auth || effectiveRequest.auth.type === 'inherit' || effectiveRequest.auth.type === 'none') && parentCol?.auth && parentCol.auth.type !== 'none' && (!effectiveRequest.auth || effectiveRequest.auth.type === 'inherit')) {
  effectiveRequest = { ...effectiveRequest, auth: parentCol.auth };
}

// Merge all active variable scopes: Collection variables first, then Environment variables override
const allVars: Record<string, string> = { ...colVars, ...envVars };

// Deeply interpolate request fields on client so URL, params, headers, and body are fully resolved
const interpolatedRequest: ApiRequestData = interpolateDeep(effectiveRequest, allVars);

const isLocalhostTarget = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?([/?#]|$)/i.test(
  (interpolatedRequest.url || '').trim()
);

// Only bypass the backend proxy for localhost targets when the backend itself is remote (e.g. Vercel).
// When running locally (desktop app or local server), use /api/proxy/send so CORS-less responses
// such as PHP/Laravel dd() and dump() debug output are returned just like Postman.
const apiBaseUrl = getApiBaseUrl();
const isBackendLocal =
  (apiBaseUrl
    ? /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?([/?#]|$)/i.test(apiBaseUrl)
    : typeof window !== 'undefined' &&
      (/^(localhost|127\.0\.0\.1)$/i.test(window.location.hostname) ||
        window.location.protocol === 'file:'));
const shouldUseDirectFetch = isLocalhostTarget && !isBackendLocal;

const buildDirectResponse = async (): Promise<ApiResponseData> => {
  const url = interpolatedRequest.url.trim();
  const method = (interpolatedRequest.method || 'GET').toUpperCase();

  const headers: Record<string, string> = {};
  for (const h of interpolatedRequest.headers || []) {
    if (h.isEnabled && h.key) headers[h.key] = h.value ?? '';
  }

  if (interpolatedRequest.auth) {
    const auth = interpolatedRequest.auth as any;
    if (auth.type === 'bearer') {
      const token = auth.bearer?.token ?? auth.token;
      if (token) headers['Authorization'] = `Bearer ${token}`;
    } else if (auth.type === 'basic') {
      const username = auth.basic?.username ?? auth.username;
      const password = auth.basic?.password ?? auth.password ?? '';
      if (username) headers['Authorization'] = `Basic ${btoa(`${username}:${password}`)}`;
    } else if (auth.type === 'apikey') {
      const apiKey = auth.apiKey ?? auth.apikey ?? auth;
      const k = apiKey?.key;
      const v = apiKey?.value;
      const addTo = apiKey?.addTo ?? apiKey?.in;
      if (k && v && (!addTo || addTo === 'header')) {
        headers[k] = v;
      }
    }
  }

  let body: BodyInit | undefined;
  const bodyType = interpolatedRequest.bodyType || 'none';
  const reqAny = interpolatedRequest as any;
  if (method !== 'GET' && method !== 'HEAD' && bodyType !== 'none') {
    if (bodyType === 'json') {
      if (!headers['Content-Type'] && !headers['content-type']) headers['Content-Type'] = 'application/json';
      body = interpolatedRequest.bodyContent || '';
    } else if (bodyType === 'raw') {
      if (!headers['Content-Type'] && !headers['content-type']) headers['Content-Type'] = 'text/plain';
      body = interpolatedRequest.bodyContent || '';
    } else if (bodyType === 'graphql') {
      if (!headers['Content-Type'] && !headers['content-type']) headers['Content-Type'] = 'application/json';
      body = interpolatedRequest.bodyContent || '';
    } else if (bodyType === 'form-data') {
      const fd = new FormData();
      const fields = reqAny.formDataFields || reqAny.formData || [];
      for (const f of fields) {
        if (f.isEnabled && f.key) fd.append(f.key, f.value ?? '');
      }
      body = fd;
    } else if (bodyType === 'x-www-form-urlencoded') {
      const params = new URLSearchParams();
      const fields = reqAny.formDataFields || reqAny.urlencoded || reqAny.formData || [];
      for (const f of fields) {
        if (f.isEnabled && f.key) params.append(f.key, f.value ?? '');
      }
      if (!headers['Content-Type'] && !headers['content-type']) headers['Content-Type'] = 'application/x-www-form-urlencoded';
      body = params.toString();
    }
  }

  const startTime = Date.now();
  let directRes: Response;
  try {
    directRes = await fetch(url, { method, headers, body, signal: controller.signal });
  } catch (fetchErr: any) {
    const msg = fetchErr?.message || 'Failed to fetch';
    if (/failed to fetch/i.test(msg)) {
      throw new Error(
        `Direct fetch failed (${msg}). If the endpoint returned a debug response like dd()/dump() without CORS headers, run InternalAPI locally (desktop app or local server) so requests go through the Node proxy without browser CORS restrictions.`
      );
    }
    throw new Error(`Direct fetch failed: ${msg}`);
  }
  const elapsed = Date.now() - startTime;

  const rawText = await directRes.text();
  const responseBody = rawText;

  const responseHeaders: Record<string, string> = {};
  directRes.headers.forEach((val, key) => { responseHeaders[key] = val; });

  const cookies: Array<{ name: string; value: string }> = [];
  const setCookie = directRes.headers.get('set-cookie');
  if (setCookie) {
    for (const part of setCookie.split(',')) {
      const kv = part.trim().split(';')[0].split('=');
      if (kv.length >= 2) cookies.push({ name: kv[0].trim(), value: kv.slice(1).join('=').trim() });
    }
  }

  return {
    status: directRes.status,
    statusText: directRes.statusText || String(directRes.status),
    headers: responseHeaders,
    cookies,
    body: responseBody,
    size: new TextEncoder().encode(rawText).length,
    time: elapsed,
  };
};

try {
  let responseData: ApiResponseData;

  if (shouldUseDirectFetch) {
    responseData = await buildDirectResponse();
  } else {
    const res = await apiFetch('/api/proxy/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        request: interpolatedRequest,
        environmentId: activeEnvironmentId,
        workspaceId: activeWorkspaceId,
        environmentVariables: envVars,
        collectionVariables: colVars,
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      const errorText = await res.text();
      let message = `Server returned HTTP ${res.status}: ${res.statusText || 'Error'}`;
      try {
        const parsed = JSON.parse(errorText);
        if (parsed.error) message = typeof parsed.error === 'string' ? parsed.error : JSON.stringify(parsed.error);
        else if (parsed.message) message = parsed.message;
      } catch {
        if (errorText.trim()) {
          message = errorText.trim();
        }
      }
      throw new Error(message);
    }

    try {
      responseData = await res.json();
    } catch (jsonErr: any) {
      throw new Error(`Failed to parse backend response: ${jsonErr.message}`);
    }
  }

  let testResults: TestResultItem[] = [];
  let scriptLogs: string[] = [];

  if (parentCol?.postScript && responseData) {
    const colPostResult = executeScript(parentCol.postScript, {
      environment: { ...envVars },
      variables: {},
      collectionVariables: { ...colVars },
      request: {
        url: tab.request.url,
        method: tab.request.method,
        headers: requestHeaders,
      },
      response: {
        status: responseData.status,
        statusText: responseData.statusText,
        headers: responseData.headers,
        body: responseData.body,
        time: responseData.time,
      },
    });
    testResults.push(...colPostResult.tests);
    scriptLogs.push(...colPostResult.logs);
    applyEnvMutations(colPostResult.environmentMutations);
    applyColMutations(colPostResult.collectionMutations);
  }

  if (tab.request.postScript && responseData) {
    const postResult = executeScript(tab.request.postScript, {
      environment: { ...envVars },
      variables: {},
      collectionVariables: { ...colVars },
      request: {
        url: tab.request.url,
        method: tab.request.method,
        headers: requestHeaders,
      },
      response: {
        status: responseData.status,
        statusText: responseData.statusText,
        headers: responseData.headers,
        body: responseData.body,
        time: responseData.time,
      },
    });

    testResults.push(...postResult.tests);
    scriptLogs.push(...postResult.logs);
    applyEnvMutations(postResult.environmentMutations);
    applyColMutations(postResult.collectionMutations);
  }

  set((state) => ({
    tabs: state.tabs.map((t) =>
      t.id === tabId
        ? {
            ...t,
            response: responseData,
            testResults: testResults.length > 0 ? testResults : undefined,
            scriptLogs: scriptLogs.length > 0 ? scriptLogs : undefined,
            isLoading: false,
          }
        : t
    ),
  }));

  get().refreshHistory();
} catch (err: any) {
  if (err.name === 'AbortError' || controller.signal.aborted) {
    set((state) => ({
      tabs: state.tabs.map((t) =>
        t.id === tabId
          ? {
              ...t,
              isLoading: false,
              response: {
                status: 0,
                statusText: 'Canceled',
                headers: {},
                cookies: [],
                body: 'Request canceled by user.',
                size: 0,
                time: 0,
              },
            }
          : t
      ),
    }));
    return;
  }

  set((state) => ({
    tabs: state.tabs.map((t) =>
      t.id === tabId
        ? {
            ...t,
            isLoading: false,
            response: {
              status: 0,
              statusText: 'Error',
              headers: {},
              cookies: [],
              body: '',
              size: 0,
              time: 0,
              error: err.message || 'Request execution failed',
            },
          }
        : t
    ),
  }));
} finally {
  if (inFlightControllers.get(tabId) === controller) {
    inFlightControllers.delete(tabId);
  }
}


},

saveCurrentRequest: async (collectionId, folderId) => {
const { tabs, activeTabId, collections, saveCollectionSettings } = get();
const activeTab = tabs.find((t) => t.id === activeTabId);
if (!activeTab) return;

if (activeTab.type === 'collection' && activeTab.collectionId) {
  if (!get().getUserPermissions().canEdit) {
    console.warn('Action blocked: user lacks edit permission');
    return;
  }
  const col = collections.find((c) => c.id === activeTab.collectionId);
  if (col) {
    await saveCollectionSettings(col);
  }
  return;
}

const req = activeTab.request;
const colId = collectionId || req.collectionId || collections[0]?.id;
if (!colId) return;

const targetCol = collections.find((c) => c.id === colId);
if (!targetCol) return;

const isExistingReq = req.id && (
  (targetCol.requests || []).some((r) => r.id === req.id) ||
  (targetCol.folders || []).some((f) => (f.requests || []).some((r) => r.id === req.id))
);
const requiredPerm = isExistingReq ? get().getUserPermissions().canEdit : get().getUserPermissions().canAdd;
if (!requiredPerm) {
  console.warn(`Action blocked: user lacks ${isExistingReq ? 'edit' : 'add'} permission`);
  return;
}

const updatedCol = { ...targetCol };
const savedReq: ApiRequestData = {
  ...req,
  name: req.name?.trim() || 'Untitled Request',
  id: req.id || `req-${Date.now()}`,
  collectionId: colId,
  folderId: folderId ?? req.folderId ?? null,
};

if (savedReq.folderId) {
  updatedCol.folders = updatedCol.folders.map((f) => {
    if (f.id === savedReq.folderId) {
      const reqs = f.requests || [];
      const idx = reqs.findIndex((r) => r.id === savedReq.id);
      const next = idx >= 0 ? [...reqs] : [...reqs, savedReq];
      if (idx >= 0) next[idx] = savedReq;
      return { ...f, requests: next };
    }
    return f;
  });
} else {
  const reqs = updatedCol.requests || [];
  const idx = reqs.findIndex((r) => r.id === savedReq.id);
  const next = idx >= 0 ? [...reqs] : [...reqs, savedReq];
  if (idx >= 0) next[idx] = savedReq;
  updatedCol.requests = next;
}

const envParam = get().activeEnvironmentId ? `?environmentId=${encodeURIComponent(get().activeEnvironmentId!)}` : '';
const res = await apiFetch(`/api/collections${envParam}`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(updatedCol),
});
const saved = await res.json();

const nextCollections = collections.map((c) => (c.id === saved.id ? saved : c));
const nextTabs = tabs.map((t) =>
  t.id === activeTabId ? { ...t, request: savedReq, isDirty: false } : t
);

set({ collections: nextCollections, tabs: nextTabs });
setStoredItem('internalapi_collections', JSON.stringify(nextCollections));
persistTabs(nextTabs);


},

saveTabRequest: async (tabId, collectionId, folderId) => {
const { tabs, collections, saveCollectionSettings } = get();
const tab = tabs.find((t) => t.id === tabId);
if (!tab) return false;

if (tab.type === 'collection' && tab.collectionId) {
  const col = collections.find((c) => c.id === tab.collectionId);
  if (col) {
    return saveCollectionSettings(col);
  }
  return false;
}

let targetCollections = [...collections];
let colId = collectionId || tab.request.collectionId;

if (!colId && targetCollections.length > 0) {
  colId = targetCollections[0].id;
}

if (!colId || targetCollections.length === 0) {
  await get().createCollection('Saved Requests');
  targetCollections = get().collections;
  colId = targetCollections[0]?.id;
}

if (!colId) return false;

const targetCol = targetCollections.find((c) => c.id === colId);
if (!targetCol) return false;

const updatedCol = { ...targetCol };
const savedReq: ApiRequestData = {
  ...tab.request,
  name: tab.name?.trim() || tab.request.name?.trim() || 'Untitled Request',
  id: tab.request.id || `req-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
  collectionId: colId,
  folderId: folderId !== undefined ? folderId : (tab.request.folderId ?? null),
};

if (savedReq.folderId) {
  updatedCol.folders = (updatedCol.folders || []).map((f) => {
    if (f.id === savedReq.folderId) {
      const reqs = f.requests || [];
      const idx = reqs.findIndex((r) => r.id === savedReq.id);
      const next = idx >= 0 ? [...reqs] : [...reqs, savedReq];
      if (idx >= 0) next[idx] = savedReq;
      return { ...f, requests: next };
    }
    return f;
  });
} else {
  const reqs = updatedCol.requests || [];
  const idx = reqs.findIndex((r) => r.id === savedReq.id);
  const next = idx >= 0 ? [...reqs] : [...reqs, savedReq];
  if (idx >= 0) next[idx] = savedReq;
  updatedCol.requests = next;
}

const envParam = get().activeEnvironmentId ? `?environmentId=${encodeURIComponent(get().activeEnvironmentId!)}` : '';
const res = await apiFetch(`/api/collections${envParam}`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(updatedCol),
});

if (res.ok) {
  const saved = await res.json();
  const nextCollections = targetCollections.map((c) => (c.id === saved.id ? saved : c));
  const nextTabs = get().tabs.map((t) =>
    t.id === tabId ? { ...t, name: savedReq.name, request: savedReq, isDirty: false } : t
  );
  set({ collections: nextCollections, tabs: nextTabs });
  setStoredItem('internalapi_collections', JSON.stringify(nextCollections));
  persistTabs(nextTabs);
  return true;
}
return false;


},

saveEnvironment: async (env) => {
const existing = get().environments.some((e) => e.id === env.id);
const requiredPerm = existing ? get().getUserPermissions().canEdit : get().getUserPermissions().canAdd;
if (!requiredPerm) {
console.warn(`Action blocked: user lacks ${existing ? 'edit' : 'add'} permission`);
return;
}
let saved = env;
try {
const res = await apiFetch('/api/environments', {
method: 'POST',
headers: { 'Content-Type': 'application/json' },
body: JSON.stringify(env),
});
if (res.ok) {
const data = await res.json();
if (data && data.id) saved = data;
}
} catch (e) {
console.warn('Network error saving environment to backend, updating local state:', e);
}

const currentEnvs = get().environments;
const idx = currentEnvs.findIndex((e) => e.id === saved.id || e.id === env.id);
const next = [...currentEnvs];
if (idx >= 0) next[idx] = saved;
else next.push(saved);

set({ environments: next });
setStoredItem('internalapi_environments', JSON.stringify(next));

if (get().activeEnvironmentId === saved.id || !get().activeEnvironmentId) {
  get().loadCollections();
}


},

deleteEnvironment: async (id) => {
if (!get().getUserPermissions().canDelete) {
console.warn('Action blocked: user lacks delete permission');
return;
}
await apiFetch(`/api/environments/${id}`, { method: 'DELETE' });
const next = get().environments.filter((e) => e.id !== id);
set({
environments: next,
activeEnvironmentId: get().activeEnvironmentId === id ? null : get().activeEnvironmentId,
});
setStoredItem('internalapi_environments', JSON.stringify(next));
},

createCollection: async (name) => {
if (!get().getUserPermissions().canAdd) {
console.warn('Action blocked: user lacks add permission');
return;
}
const { activeWorkspaceId } = get();
const newCol: Collection = {
id: `col-${Date.now()}`,
workspaceId: activeWorkspaceId,
name,
sortOrder: 0,
folders: [],
requests: [],
};
const envParam = get().activeEnvironmentId ? `?environmentId=${encodeURIComponent(get().activeEnvironmentId!)}` : '';
const res = await apiFetch(`/api/collections${envParam}`, {
method: 'POST',
headers: { 'Content-Type': 'application/json' },
body: JSON.stringify(newCol),
});
const saved = await res.json();
const next = [...get().collections, saved];
set({ collections: next });
setStoredItem('internalapi_collections', JSON.stringify(next));
notifySyncChannel();
},

deleteCollection: async (id) => {
if (!get().getUserPermissions().canDelete) {
console.warn('Action blocked: user lacks delete permission');
return;
}
const envParam = get().activeEnvironmentId ? `?environmentId=${encodeURIComponent(get().activeEnvironmentId!)}` : '';
await apiFetch(`/api/collections/${id}${envParam}`, { method: 'DELETE' });
const next = get().collections.filter((c) => c.id !== id);
set({ collections: next });
setStoredItem('internalapi_collections', JSON.stringify(next));
notifySyncChannel();
},

renameCollection: async (id, name) => {
if (!get().getUserPermissions().canEdit) {
console.warn('Action blocked: user lacks edit permission');
return;
}
const col = get().collections.find((c) => c.id === id);
if (!col) return;
const updated = { ...col, name };
const envParam = get().activeEnvironmentId ? `?environmentId=${encodeURIComponent(get().activeEnvironmentId!)}` : '';
const res = await apiFetch(`/api/collections${envParam}`, {
method: 'POST',
headers: { 'Content-Type': 'application/json' },
body: JSON.stringify(updated),
});
const saved = await res.json();
const next = get().collections.map((c) => (c.id === id ? saved : c));
set({ collections: next });
setStoredItem('internalapi_collections', JSON.stringify(next));
notifySyncChannel();
},

addFolder: async (collectionId, folderName) => {
if (!get().getUserPermissions().canAdd) {
console.warn('Action blocked: user lacks add permission');
return;
}
const col = get().collections.find((c) => c.id === collectionId);
if (!col) return;
const newFolder: Folder = {
id: `fld-${Date.now()}`,
collectionId,
name: folderName,
sortOrder: col.folders?.length || 0,
requests: [],
};
const updated = {
...col,
folders: [...(col.folders || []), newFolder],
};
const envParam = get().activeEnvironmentId ? `?environmentId=${encodeURIComponent(get().activeEnvironmentId!)}` : '';
const res = await apiFetch(`/api/collections${envParam}`, {
method: 'POST',
headers: { 'Content-Type': 'application/json' },
body: JSON.stringify(updated),
});
const saved = await res.json();
const next = get().collections.map((c) => (c.id === collectionId ? saved : c));
set({ collections: next });
setStoredItem('internalapi_collections', JSON.stringify(next));
},

renameFolder: async (collectionId, folderId, name) => {
if (!get().getUserPermissions().canEdit) {
console.warn('Action blocked: user lacks edit permission');
return;
}
const col = get().collections.find((c) => c.id === collectionId);
if (!col) return;
const updated = {
...col,
folders: (col.folders || []).map((f) => (f.id === folderId ? { ...f, name } : f)),
};
const envParam = get().activeEnvironmentId ? `?environmentId=${encodeURIComponent(get().activeEnvironmentId!)}` : '';
const res = await apiFetch(`/api/collections${envParam}`, {
method: 'POST',
headers: { 'Content-Type': 'application/json' },
body: JSON.stringify(updated),
});
const saved = await res.json();
const next = get().collections.map((c) => (c.id === collectionId ? saved : c));
set({ collections: next });
setStoredItem('internalapi_collections', JSON.stringify(next));
},

deleteFolder: async (collectionId, folderId) => {
if (!get().getUserPermissions().canDelete) {
console.warn('Action blocked: user lacks delete permission');
return;
}
const col = get().collections.find((c) => c.id === collectionId);
if (!col) return;
const updated = {
...col,
folders: (col.folders || []).filter((f) => f.id !== folderId),
};
const envParam = get().activeEnvironmentId ? `?environmentId=${encodeURIComponent(get().activeEnvironmentId!)}` : '';
const res = await apiFetch(`/api/collections${envParam}`, {
method: 'POST',
headers: { 'Content-Type': 'application/json' },
body: JSON.stringify(updated),
});
const saved = await res.json();
const next = get().collections.map((c) => (c.id === collectionId ? saved : c));
set({ collections: next });
setStoredItem('internalapi_collections', JSON.stringify(next));
},

addRequestToCollection: async (collectionId, folderId, name = 'New Request') => {
if (!get().getUserPermissions().canAdd) {
console.warn('Action blocked: user lacks add permission');
return;
}
const col = get().collections.find((c) => c.id === collectionId);
if (!col) return;
const newReq: ApiRequestData = {
...DEFAULT_NEW_REQUEST,
id: `req-${Date.now()}`,
name,
collectionId,
folderId,
};
const updated = { ...col };
if (folderId) {
updated.folders = (updated.folders || []).map((f) =>
f.id === folderId ? { ...f, requests: [...(f.requests || []), newReq] } : f
);
} else {
updated.requests = [...(updated.requests || []), newReq];
}
const envParam = get().activeEnvironmentId ? `?environmentId=${encodeURIComponent(get().activeEnvironmentId!)}` : '';
const res = await apiFetch(`/api/collections${envParam}`, {
method: 'POST',
headers: { 'Content-Type': 'application/json' },
body: JSON.stringify(updated),
});
const saved = await res.json();
const next = get().collections.map((c) => (c.id === collectionId ? saved : c));
set({ collections: next });
setStoredItem('internalapi_collections', JSON.stringify(next));
get().openTab(newReq, newReq.id);
},

deleteRequestFromCollection: async (collectionId, folderId, requestId) => {
if (!get().getUserPermissions().canDelete) {
console.warn('Action blocked: user lacks delete permission');
return;
}
const col = get().collections.find((c) => c.id === collectionId);
if (!col) return;
const updated = { ...col };
if (folderId) {
updated.folders = (updated.folders || []).map((f) =>
f.id === folderId ? { ...f, requests: (f.requests || []).filter((r) => r.id !== requestId) } : f
);
} else {
updated.requests = (updated.requests || []).filter((r) => r.id !== requestId);
}
const envParam = get().activeEnvironmentId ? `?environmentId=${encodeURIComponent(get().activeEnvironmentId!)}` : '';
const res = await apiFetch(`/api/collections${envParam}`, {
method: 'POST',
headers: { 'Content-Type': 'application/json' },
body: JSON.stringify(updated),
});
const saved = await res.json();
const next = get().collections.map((c) => (c.id === collectionId ? saved : c));
set({ collections: next });
setStoredItem('internalapi_collections', JSON.stringify(next));
},

renameRequestInCollection: async (collectionId, folderId, requestId, name) => {
if (!get().getUserPermissions().canEdit) {
console.warn('Action blocked: user lacks edit permission');
return;
}
const col = get().collections.find((c) => c.id === collectionId);
if (!col) return;
const updated = { ...col };
if (folderId) {
updated.folders = (updated.folders || []).map((f) =>
f.id === folderId
? {
...f,
requests: (f.requests || []).map((r) => (r.id === requestId ? { ...r, name } : r)),
}
: f
);
} else {
updated.requests = (updated.requests || []).map((r) =>
r.id === requestId ? { ...r, name } : r
);
}
const envParam = get().activeEnvironmentId ? `?environmentId=${encodeURIComponent(get().activeEnvironmentId!)}` : '';
const res = await apiFetch(`/api/collections${envParam}`, {
method: 'POST',
headers: { 'Content-Type': 'application/json' },
body: JSON.stringify(updated),
});
const saved = await res.json();
const next = get().collections.map((c) => (c.id === collectionId ? saved : c));

const nextTabs = get().tabs.map((t) =>
  t.request.id === requestId ? { ...t, name, request: { ...t.request, name } } : t
);

set({ collections: next, tabs: nextTabs });
setStoredItem('internalapi_collections', JSON.stringify(next));
persistTabs(nextTabs);


},

refreshHistory: async () => {
const { activeWorkspaceId } = get();
const res = await apiFetch(`/api/history?workspaceId=${activeWorkspaceId}`).then((r) => r.json());
if (Array.isArray(res)) {
set({ history: res });
}
},

clearHistory: async () => {
if (!get().getUserPermissions().canDelete) {
console.warn('Action blocked: user lacks delete permission');
return;
}
const { activeWorkspaceId } = get();
await apiFetch(`/api/history?workspaceId=${activeWorkspaceId}`, { method: 'DELETE' });
set({ history: [] });
},

// Workspace Actions
createWorkspace: async (name: string, description?: string, parentId?: string) => {
if (!get().getUserPermissions().canCreateWorkspaces) {
console.warn('Action blocked: user lacks permission to create workspaces');
return;
}
try {
const res = await apiFetch('/api/workspaces', {
method: 'POST',
headers: { 'Content-Type': 'application/json' },
body: JSON.stringify({ name, description, parentId }),
});
const newWs = await res.json();
if (!res.ok) {
alert(newWs?.error || newWs?.message || 'Failed to create workspace');
return;
}
if (newWs && newWs.id) {
// A team workspace is linked to its creator on the server: refresh the profile
void get().refreshCurrentUser();
set((state) => ({
workspaces: [...state.workspaces, newWs],
activeWorkspaceId: newWs.id,
isWorkspaceModalOpen: false,
}));
setStoredItem('internalapi_active_workspace_id', newWs.id);
await get().loadCollections();
await get().loadFlows();
await get().refreshHistory();
return newWs;
}
} catch (e) {
console.error('Failed to create workspace:', e);
}
},

switchWorkspace: async (workspaceId: string) => {
set({ activeWorkspaceId: workspaceId, activeFlowId: null });
setStoredItem('internalapi_active_workspace_id', workspaceId);

try {
  const envRes = await apiFetch(`/api/environments?workspaceId=${workspaceId}`).then((r) => r.json()).catch(() => []);
  const environments: Environment[] = Array.isArray(envRes) ? envRes : [];
  const currentEnvId = get().activeEnvironmentId;
  const nextEnvId =
    currentEnvId && environments.some((e) => e.id === currentEnvId)
      ? currentEnvId
      : environments[0]?.id || null;

  set({ environments, activeEnvironmentId: nextEnvId });
  setStoredItem('internalapi_environments', JSON.stringify(environments));
  setStoredItem('internalapi_active_env_id', nextEnvId || '');
} catch (e) {
  console.error('Failed to load workspace environments:', e);
}

await get().loadCollections();
await get().loadFlows();
await get().refreshHistory();


},

deleteWorkspace: async (workspaceId: string) => {
const target = get().workspaces.find((w) => w.id === workspaceId);
if (!canDeleteWorkspace(get().currentUser, target)) {
console.warn('Action blocked: user cannot delete this workspace');
return;
}
try {
const res = await apiFetch(`/api/workspaces/${workspaceId}`, { method: 'DELETE' });
const result = await res.json().catch(() => null);
if (!res.ok || !result?.success) {
alert(result?.error || result?.message || 'Failed to delete workspace');
return;
}
const remaining = get().workspaces.filter((w) => w.id !== workspaceId);
const nextActive = remaining[0]?.id || 'ws-default-company';
set({ workspaces: remaining, activeWorkspaceId: nextActive, activeFlowId: null });
setStoredItem('internalapi_active_workspace_id', nextActive);
await get().loadCollections();
await get().loadFlows();
await get().refreshHistory();
} catch (e) {
console.error('Failed to delete workspace:', e);
}
},

// Flows Actions
loadFlows: async () => {
const { activeWorkspaceId } = get();
try {
const res = await apiFetch(`/api/flows?workspaceId=${activeWorkspaceId}`).then((r) => r.json());
if (Array.isArray(res)) {
set({ flows: res });
if (get().activeFlowId && !res.some((f) => f.id === get().activeFlowId)) {
set({ activeFlowId: res[0]?.id || null });
}
}
} catch (e) {
console.error('Failed to load flows:', e);
}
},

createFlow: async (name = 'New API Flow', description = '', template = 'blank') => {
if (!get().getUserPermissions().canAdd) {
console.warn('Action blocked: user lacks add permission');
return undefined;
}
const { activeWorkspaceId } = get();
let initialNodes: FlowNode[] = [];

if (template === 'auth_fetch') {
  initialNodes = [
    {
      id: `node-${Date.now()}-1`,
      type: 'start',
      title: 'Start: Configuration',
      config: {
        initialVars: [
          { key: 'baseUrl', value: 'https://httpbin.org' },
          { key: 'username', value: 'developer' },
        ],
      },
    },
    {
      id: `node-${Date.now()}-2`,
      type: 'request',
      title: 'Request: Authenticate',
      config: {
        method: 'POST',
        url: '{{baseUrl}}/post',
        headers: [{ id: 'h-1', key: 'Content-Type', value: 'application/json', isEnabled: true }],
        bodyType: 'json',
        bodyContent: '{\n  "user": "{{username}}",\n  "token": "tok_flow_sec_884"\n}',
      },
    },
    {
      id: `node-${Date.now()}-3`,
      type: 'extract',
      title: 'Extract: Auth Token',
      config: {
        extractVarName: 'authToken',
        extractPath: 'json.token',
      },
    },
    {
      id: `node-${Date.now()}-4`,
      type: 'delay',
      title: 'Delay: Network Wait',
      config: {
        delayMs: 300,
      },
    },
    {
      id: `node-${Date.now()}-5`,
      type: 'request',
      title: 'Request: Fetch Secured Headers',
      config: {
        method: 'GET',
        url: '{{baseUrl}}/headers',
        headers: [{ id: 'h-2', key: 'Authorization', value: 'Bearer {{authToken}}', isEnabled: true }],
        bodyType: 'none',
      },
    },
    {
      id: `node-${Date.now()}-6`,
      type: 'output',
      title: 'Output: Verify Complete',
      config: {
        logMessage: 'Authentication verified! Authorized token: {{authToken}}',
      },
    },
  ];
} else if (template === 'create_verify') {
  initialNodes = [
    {
      id: `node-${Date.now()}-1`,
      type: 'start',
      title: 'Start: Setup Payload',
      config: {
        initialVars: [
          { key: 'apiUrl', value: 'https://httpbin.org' },
          { key: 'itemName', value: 'Widget-A1' },
        ],
      },
    },
    {
      id: `node-${Date.now()}-2`,
      type: 'request',
      title: 'Request: Create Resource',
      config: {
        method: 'POST',
        url: '{{apiUrl}}/post',
        headers: [{ id: 'h-1', key: 'Content-Type', value: 'application/json', isEnabled: true }],
        bodyType: 'json',
        bodyContent: '{\n  "name": "{{itemName}}",\n  "status": "ready"\n}',
      },
    },
    {
      id: `node-${Date.now()}-3`,
      type: 'extract',
      title: 'Extract: Verified Status',
      config: {
        extractVarName: 'resourceStatus',
        extractPath: 'json.status',
      },
    },
    {
      id: `node-${Date.now()}-4`,
      type: 'condition',
      title: 'Condition: Assert Status is ready',
      config: {
        conditionField: '{{resourceStatus}}',
        conditionOperator: '==',
        conditionValue: 'ready',
      },
    },
    {
      id: `node-${Date.now()}-5`,
      type: 'output',
      title: 'Output: Success Summary',
      config: {
        logMessage: 'Resource {{itemName}} verified with status: {{resourceStatus}}',
      },
    },
  ];
} else {
  initialNodes = [
    {
      id: `node-${Date.now()}-1`,
      type: 'start',
      title: 'Start: Base Parameters',
      config: {
        initialVars: [{ key: 'baseUrl', value: 'https://httpbin.org' }],
      },
    },
    {
      id: `node-${Date.now()}-2`,
      type: 'request',
      title: 'Request: Ping Service',
      config: {
        method: 'GET',
        url: '{{baseUrl}}/get',
        headers: [],
        bodyType: 'none',
      },
    },
    {
      id: `node-${Date.now()}-3`,
      type: 'output',
      title: 'Output: Status Report',
      config: {
        logMessage: 'Ping service completed! Status: {{lastStatus}}',
      },
    },
  ];
}

const newFlow: Flow = {
  id: `flow-${Date.now()}`,
  workspaceId: activeWorkspaceId,
  name,
  description,
  nodes: initialNodes,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

try {
  const res = await apiFetch('/api/flows', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(newFlow),
  });
  const saved = await res.json();
  set((state) => ({
    flows: [...state.flows, saved],
    activeFlowId: saved.id,
    activeView: 'flows',
  }));
  return saved;
} catch (e) {
  console.error('Failed to create flow:', e);
}


},

saveFlow: async (flow: Flow) => {
const existing = get().flows.some((f) => f.id === flow.id);
const requiredPerm = existing ? get().getUserPermissions().canEdit : get().getUserPermissions().canAdd;
if (!requiredPerm) {
console.warn(`Action blocked: user lacks ${existing ? 'edit' : 'add'} permission`);
return;
}
try {
const res = await apiFetch('/api/flows', {
method: 'POST',
headers: { 'Content-Type': 'application/json' },
body: JSON.stringify(flow),
});
const saved = await res.json();
set((state) => ({
flows: state.flows.map((f) => (f.id === flow.id ? saved : f)),
}));
} catch (e) {
console.error('Failed to save flow:', e);
}
},

deleteFlow: async (id: string) => {
if (!get().getUserPermissions().canDelete) {
console.warn('Action blocked: user lacks delete permission');
return;
}
try {
await apiFetch(`/api/flows/${id}`, { method: 'DELETE' });
set((state) => ({
flows: state.flows.filter((f) => f.id !== id),
activeFlowId: state.activeFlowId === id ? null : state.activeFlowId,
}));
} catch (e) {
console.error('Failed to delete flow:', e);
}
},

stopFlow: () => {
set({ isFlowRunning: false });
},

runFlow: async (flowId: string) => {
const { flows, activeEnvironmentId, activeWorkspaceId, environments } = get();
const flow = flows.find((f) => f.id === flowId);
if (!flow || !flow.nodes || flow.nodes.length === 0) return;

const activeEnv = environments.find((e) => e.id === activeEnvironmentId);
const baseVars: Record<string, string> = {};
if (activeEnv) {
  for (const v of activeEnv.variables) {
    if (v.isEnabled !== false && v.key) baseVars[v.key] = v.value ?? '';
  }
}

const runtimeVars: Record<string, any> = { ...baseVars };
const logs: FlowStepLog[] = [];
const initialReport: FlowExecutionReport = {
  flowId,
  status: 'running',
  currentStepIndex: 0,
  totalSteps: flow.nodes.length,
  startTime: new Date().toISOString(),
  variables: { ...runtimeVars },
  logs: [],
};

set({ isFlowRunning: true, flowReport: initialReport });

let lastResponse: ApiResponseData | null = null;
let hasFailed = false;

for (let i = 0; i < flow.nodes.length; i++) {
  if (!get().isFlowRunning) {
    logs.push({
      nodeId: flow.nodes[i].id,
      nodeTitle: flow.nodes[i].title,
      type: flow.nodes[i].type,
      status: 'skipped',
      message: 'Flow cancelled by user',
    });
    break;
  }

  const node = flow.nodes[i];
  const stepLog: FlowStepLog = {
    nodeId: node.id,
    nodeTitle: node.title,
    type: node.type,
    status: 'running',
  };

  set((state) => ({
    flowReport: state.flowReport
      ? {
          ...state.flowReport,
          currentStepIndex: i,
          logs: [...logs, stepLog],
          variables: { ...runtimeVars },
        }
      : null,
  }));

  const tStart = performance.now();

  try {
    if (node.type === 'start') {
      if (Array.isArray(node.config.initialVars)) {
        for (const item of node.config.initialVars) {
          if (item.key) runtimeVars[item.key] = item.value;
        }
      }
      stepLog.status = 'success';
      stepLog.message = `Initialized ${node.config.initialVars?.length || 0} variable(s)`;
    } else if (node.type === 'request') {
      const stringVars: Record<string, string> = {};
      for (const [k, v] of Object.entries(runtimeVars)) {
        stringVars[k] = typeof v === 'object' ? JSON.stringify(v) : String(v ?? '');
      }

      const rawUrl = node.config.url || '';
      const resolvedUrl = interpolateVariables(rawUrl, stringVars);
      const resolvedBody = node.config.bodyContent
        ? interpolateVariables(node.config.bodyContent, stringVars)
        : '';

      const resolvedHeaders = (node.config.headers || []).map((h) => ({
        ...h,
        value: interpolateVariables(h.value, stringVars),
      }));

      const reqData: ApiRequestData = {
        name: node.title,
        method: node.config.method || 'GET',
        url: resolvedUrl,
        queryParams: [],
        headers: resolvedHeaders,
        pathVars: [],
        auth: { type: 'none' },
        bodyType: node.config.bodyType || 'json',
        bodyContent: resolvedBody,
        settings: { timeoutMs: 30000, followRedirects: true, verifySsl: true },
      };

      const res = await apiFetch('/api/proxy/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          request: reqData,
          environmentId: activeEnvironmentId,
          workspaceId: activeWorkspaceId,
          environmentVariables: stringVars,
        }),
      });

      if (!res.ok) {
        const errorText = await res.text();
        throw new Error(`Proxy error (${res.status}): ${errorText || res.statusText}`);
      }

      const resp: ApiResponseData = await res.json();
      lastResponse = resp;
      runtimeVars['lastStatus'] = resp.status;
      runtimeVars['lastStatusText'] = resp.statusText;

      let parsedBody = resp.body;
      try {
        if (typeof resp.body === 'string') {
          parsedBody = JSON.parse(resp.body);
        }
      } catch {}
      runtimeVars['lastBody'] = parsedBody;

      stepLog.httpStatus = resp.status;
      stepLog.durationMs = Math.round(performance.now() - tStart);
      stepLog.data = {
        url: resolvedUrl,
        method: node.config.method || 'GET',
        status: resp.status,
        time: resp.time,
        bodySnippet:
          typeof resp.body === 'string'
            ? resp.body.slice(0, 300)
            : JSON.stringify(resp.body).slice(0, 300),
      };

      if (resp.status >= 200 && resp.status < 400) {
        stepLog.status = 'success';
        stepLog.message = `${node.config.method || 'GET'} ${resolvedUrl} -> ${resp.status} ${resp.statusText || 'OK'} (${resp.time}ms)`;
      } else {
        stepLog.status = 'failed';
        stepLog.message = `HTTP ${resp.status}: ${resp.statusText || 'Error response'}`;
        hasFailed = true;
      }
    } else if (node.type === 'extract') {
      const varName = node.config.extractVarName?.trim();
      const path = node.config.extractPath?.trim();
      if (!varName) {
        stepLog.status = 'failed';
        stepLog.message = 'No variable name specified';
        hasFailed = true;
      } else if (!lastResponse) {
        stepLog.status = 'failed';
        stepLog.message = 'No prior HTTP response found to extract from';
        hasFailed = true;
      } else {
        const sourceObj = runtimeVars['lastBody'];
        let val: any = undefined;

        const resolvePath = (obj: any, p: string) => {
          const parts = p.replace(/\[(\d+)\]/g, '.$1').split('.').filter(Boolean);
          let curr = obj;
          for (const part of parts) {
            if (curr == null) return undefined;
            curr = curr[part];
          }
          return curr;
        };

        if (path === 'status') {
          val = lastResponse.status;
        } else if (path?.startsWith('headers.')) {
          const targetHeader = path.slice(8).toLowerCase();
          const headersObj = (lastResponse.headers || {}) as Record<string, string>;
          const matchedKey = Object.keys(headersObj).find((k) => k.toLowerCase() === targetHeader);
          val = matchedKey ? headersObj[matchedKey] : undefined;
        } else if (path) {
          val = resolvePath(sourceObj, path);
          if (val === undefined && /^(body|data|json)\./.test(path)) {
            val = resolvePath(sourceObj, path.replace(/^(body|data|json)\./, ''));
          }
        } else {
          val = sourceObj;
        }

        runtimeVars[varName] = val;
        stepLog.status = 'success';
        stepLog.message = `Extracted variable {{${varName}}} = ${JSON.stringify(val)}`;
        stepLog.data = { variable: varName, value: val };
      }
    } else if (node.type === 'delay') {
      const ms = Number(node.config.delayMs) || 500;
      await new Promise((r) => setTimeout(r, ms));
      stepLog.status = 'success';
      stepLog.message = `Waited ${ms}ms`;
      stepLog.durationMs = Math.round(performance.now() - tStart);
    } else if (node.type === 'condition') {
      const stringVars: Record<string, string> = {};
      for (const [k, v] of Object.entries(runtimeVars)) {
        stringVars[k] = typeof v === 'object' ? JSON.stringify(v) : String(v ?? '');
      }
      const fieldVal = interpolateVariables(node.config.conditionField || '', stringVars);
      const targetVal = interpolateVariables(node.config.conditionValue || '', stringVars);
      const op = node.config.conditionOperator || '==';

      let passed = false;
      if (op === '==') passed = String(fieldVal) === String(targetVal);
      else if (op === '!=') passed = String(fieldVal) !== String(targetVal);
      else if (op === '>') passed = Number(fieldVal) > Number(targetVal);
      else if (op === '<') passed = Number(fieldVal) < Number(targetVal);
      else if (op === 'contains') passed = String(fieldVal).includes(String(targetVal));

      if (passed) {
        stepLog.status = 'success';
        stepLog.message = `Condition met: "${fieldVal}" ${op} "${targetVal}"`;
      } else {
        stepLog.status = 'failed';
        stepLog.message = `Condition failed: "${fieldVal}" ${op} "${targetVal}"`;
        hasFailed = true;
      }
    } else if (node.type === 'output') {
      const stringVars: Record<string, string> = {};
      for (const [k, v] of Object.entries(runtimeVars)) {
        stringVars[k] = typeof v === 'object' ? JSON.stringify(v) : String(v ?? '');
      }
      const msg = interpolateVariables(node.config.logMessage || 'Flow step reached', stringVars);
      stepLog.status = 'success';
      stepLog.message = msg;
      stepLog.data = { output: msg };
    }
  } catch (err: any) {
    stepLog.status = 'failed';
    stepLog.message = err.message || 'Execution error';
    hasFailed = true;
  }

  stepLog.durationMs = stepLog.durationMs || Math.round(performance.now() - tStart);
  logs.push(stepLog);

  set((state) => ({
    flowReport: state.flowReport
      ? {
          ...state.flowReport,
          currentStepIndex: i,
          logs: [...logs],
          variables: { ...runtimeVars },
        }
      : null,
  }));
}

const finalDuration = logs.reduce((acc, l) => acc + (l.durationMs || 0), 0);
set((state) => ({
  isFlowRunning: false,
  flowReport: state.flowReport
    ? {
        ...state.flowReport,
        status: hasFailed ? 'failed' : 'success',
        endTime: new Date().toISOString(),
        durationMs: finalDuration,
        logs: [...logs],
        variables: { ...runtimeVars },
      }
    : null,
}));


},
}));