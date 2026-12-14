import { build } from 'vite';
const target = process.argv[2];
if (!['itch', 'native'].includes(target)) throw Error('Expected itch or native');
process.env.CAFE_TARGET = target;
await build();
