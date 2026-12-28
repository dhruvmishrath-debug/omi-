// Only ship website files and the reviewed, hash-checked installers.
const fs = require('node:fs');
const {createHash} = require('node:crypto');
const path = require('node:path');
const output = process.argv[2] || 'public';
const manifest = require('./packages/manifest.json');
fs.mkdirSync(path.join(output, 'packages'), {recursive:true});
for (const name of fs.readdirSync('.')) {
  if (/^[a-z-]+\.(html|js|css|png)$/.test(name) || name === 'icons')
    fs.cpSync(name, path.join(output,name), {recursive:true});
}
const checksums = [];
for (const {name,parts,sha256} of manifest) {
  if (!/^Omi-[\w.-]+\.(exe|dmg|apk)$/.test(name)) throw Error('Unexpected installer name');
  const digest = createHash('sha256');
  const target = path.join(output, 'packages', name);
  const fd = fs.openSync(target,'w');
  try {
    for(const part of parts){
      if(path.basename(part)!==part)throw Error('Invalid part');
      const buf=fs.readFileSync(path.join('packages',part));
      digest.update(buf);
      fs.writeFileSync(fd,buf);
    }
  } finally { fs.closeSync(fd); }
  if(digest.digest('hex') !== sha256)throw Error('Checksum mismatch for '+name);
  checksums.push(sha256+'  '+name);
}
fs.writeFileSync(path.join(output,'packages','SHA256SUMS.txt'),checksums.join('\n')+'\n');
