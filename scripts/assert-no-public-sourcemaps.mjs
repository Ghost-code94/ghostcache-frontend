import { readdir, readFile, stat } from 'node:fs/promises';
import { relative, resolve } from 'node:path';

const buildDirectory = resolve(process.argv[2] || 'build');
const sourceMapFiles = [];
const sourceMapReferences = [];
const textAssetPattern = /\.(?:css|html|[cm]?js)$/i;
const sourceMapReferencePattern = /sourceMappingURL\s*=/i;

async function inspect(directory) {
  const entries = await readdir(directory, { withFileTypes: true });

  for (const entry of entries) {
    const absolutePath = resolve(directory, entry.name);

    if (entry.isDirectory()) {
      await inspect(absolutePath);
      continue;
    }

    if (!entry.isFile()) continue;

    const publicPath = relative(buildDirectory, absolutePath);
    if (/\.map$/i.test(entry.name)) {
      sourceMapFiles.push(publicPath);
    }

    if (textAssetPattern.test(entry.name)) {
      const contents = await readFile(absolutePath, 'utf8');
      if (sourceMapReferencePattern.test(contents)) {
        sourceMapReferences.push(publicPath);
      }
    }
  }
}

try {
  const buildStats = await stat(buildDirectory);
  if (!buildStats.isDirectory()) {
    throw new Error(`${buildDirectory} is not a directory`);
  }
  await inspect(buildDirectory);
} catch (error) {
  console.error(`Unable to inspect public build directory: ${error.message}`);
  process.exit(1);
}

if (sourceMapFiles.length > 0 || sourceMapReferences.length > 0) {
  console.error('Public source maps are forbidden. Refusing to deploy this build.');
  for (const file of sourceMapFiles) {
    console.error(`  source map file: ${file}`);
  }
  for (const file of sourceMapReferences) {
    console.error(`  sourceMappingURL reference: ${file}`);
  }
  process.exit(1);
}

console.log('Verified public build contains no source maps or sourceMappingURL references.');
