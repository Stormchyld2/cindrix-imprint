import { defineConfig } from '@vivliostyle/cli';
import { readFileSync } from 'node:fs';

const book = JSON.parse(readFileSync(new URL('./prototype/book.json', import.meta.url), 'utf8'));

export default defineConfig({
  title: book.title,
  language: 'en',
  size: 'letter',
  entry: book.sections.map(section => 'prototype/' + section.path),
  theme: './prototype/book.css',
  workspaceDir: '.vivliostyle',
  output: 'exports/prototype.pdf',
});
