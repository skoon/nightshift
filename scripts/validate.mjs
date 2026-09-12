import { validateContent, readContent } from './content-schema.mjs';
console.log('Validated authored content:', validateContent(...readContent()));
