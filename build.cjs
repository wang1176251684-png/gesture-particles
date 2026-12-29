const fs=require('node:fs');
process.chdir(__dirname);
fs.mkdirSync('dist',{recursive:true});
for(const file of ['index.html','app.js','motion.js','art.js','style.css']){
  fs.copyFileSync(file,'dist/'+file);
}
const hands='node_modules/@mediapipe/hands';
fs.cpSync(fs.existsSync(hands)?hands:'vendor/hands','dist/vendor/hands',{recursive:true});
