import { readFileSync, writeFileSync } from 'node:fs';
const ios = process.argv[2] === 'ios';
const file = ios ? 'src-tauri/gen/apple/tuxedocafe_iOS/Info.plist' :
 'src-tauri/gen/android/app/src/main/AndroidManifest.xml';
const original = readFileSync(file,'utf8');
const landscape = ios ? original.replace(/\s*<string>UIInterfaceOrientationPortrait(?:UpsideDown)?<\/string>/g,'') :
 original.replace(/(<activity\s+)(?!android:screenOrientation)/,'$1android:screenOrientation="sensorLandscape" ');
if (!landscape.includes(ios ? 'UIInterfaceOrientationLandscapeLeft' : 'sensorLandscape')) throw Error('Check generated mobile manifest');
writeFileSync(file, landscape);
