// The "About" dialog: what the app is, which open-source work it builds on, and
// the copyright line.

import { createCloseButton } from './dialogClose';
import { ABOUT } from './strings';
import { createWordmark } from './wordmark';

/** Open-source software and data the app uses. */
interface Credit {
  name: string;
  url: string;
  license: string;
  /** What it is used for. */
  role: string;
}

const CREDITS: readonly Credit[] = [
  { name: 'three.js', url: 'https://threejs.org/', license: 'MIT', role: ABOUT.roles.three },
  { name: 'Vite', url: 'https://vite.dev/', license: 'MIT', role: ABOUT.roles.vite },
  { name: 'TypeScript', url: 'https://www.typescriptlang.org/', license: 'Apache-2.0', role: ABOUT.roles.typescript },
  { name: 'Vitest', url: 'https://vitest.dev/', license: 'MIT', role: ABOUT.roles.vitest },
  { name: 'ESLint', url: 'https://eslint.org/', license: 'MIT', role: ABOUT.roles.eslint },
  { name: 'cdt2d', url: 'https://github.com/mikolalysenko/cdt2d', license: 'MIT', role: ABOUT.roles.cdt2d },
  { name: 'Jost', url: 'https://github.com/indestructible-type/Jost', license: 'OFL-1.1', role: ABOUT.roles.jost },
  {
    name: 'Bambu Studio',
    url: 'https://github.com/bambulab/BambuStudio',
    license: 'AGPL-3.0',
    role: ABOUT.roles.bambu,
  },
];

export interface AboutDialog {
  open(): void;
}

/** Builds the dialog inside `dialog`. `version` is shown next to the app's name. */
export function createAboutDialog(dialog: HTMLDialogElement, version: string): AboutDialog {
  const title = document.createElement('h2');
  const versionLabel = document.createElement('span');
  versionLabel.className = 'about-version';
  versionLabel.textContent = ABOUT.version(version);
  title.append(createWordmark(), ' ', versionLabel);

  const description = document.createElement('p');
  description.textContent = ABOUT.description;

  const audience = document.createElement('p');
  audience.textContent = ABOUT.audience;

  const privacy = document.createElement('p');
  privacy.className = 'about-privacy';
  privacy.textContent = ABOUT.privacy;

  const heading = document.createElement('h3');
  heading.textContent = ABOUT.creditsHeading;

  const list = document.createElement('ul');
  list.className = 'about-credits';
  for (const credit of CREDITS) {
    const item = document.createElement('li');
    const link = document.createElement('a');
    link.href = credit.url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = credit.name;
    const license = document.createElement('span');
    license.className = 'about-license';
    license.textContent = credit.license;
    const role = document.createElement('span');
    role.className = 'about-role';
    role.textContent = credit.role;
    item.append(link, license, role);
    list.append(item);
  }

  // Footer: who made it on the left and where to reach them on the right, then the
  // licence with the link to the source as a quiet line underneath.
  const footer = document.createElement('footer');
  footer.className = 'about-footer';
  const copyright = document.createElement('span');
  copyright.className = 'about-copyright';
  copyright.textContent = ABOUT.copyright;
  const mail = document.createElement('a');
  mail.className = 'about-contact';
  mail.href = `mailto:${ABOUT.contact}`;
  mail.textContent = ABOUT.contact;
  const source = document.createElement('a');
  source.href = ABOUT.sourceUrl;
  source.target = '_blank';
  source.rel = 'noopener noreferrer';
  source.textContent = ABOUT.source;
  const license = document.createElement('p');
  license.className = 'about-license-note';
  const feedback = document.createElement('a');
  feedback.href = ABOUT.feedbackUrl;
  feedback.target = '_blank';
  feedback.rel = 'noopener noreferrer';
  feedback.textContent = ABOUT.feedback;
  // The links are part of the sentence, in the same size.
  license.append(`${ABOUT.license} `, source, ' · ', feedback);
  const trademark = document.createElement('p');
  trademark.className = 'about-license-note';
  trademark.textContent = ABOUT.trademark;
  footer.append(copyright, mail, license, trademark);

  // First in the dialog, so the focus starts on it and not on a link in the list.
  const close = createCloseButton(dialog, ABOUT.close);

  dialog.replaceChildren(close, title, description, audience, privacy, heading, list, footer);
  // A click on the backdrop (the dialog element itself, outside its content) closes it.
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });

  return { open: () => dialog.showModal() };
}
