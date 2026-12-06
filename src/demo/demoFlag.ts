// Demo mode flag: a file in the app's documents folder. Present means the app starts in demo mode.
// Same File API pattern as src/backup/share.ts; not unit tested.
import { File, Paths } from 'expo-file-system';

const FLAG_NAME = 'demo-mode.flag';

function flagFile(): File {
  return new File(Paths.document, FLAG_NAME);
}

export function readDemoFlag(): boolean {
  return flagFile().exists;
}

export function writeDemoFlag(on: boolean): void {
  const file = flagFile();
  if (on) {
    file.create({ overwrite: true });
  } else if (file.exists) {
    file.delete();
  }
}
