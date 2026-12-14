// Verify each front photograph against the active/passive pairs in Figma.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const h=fs.readFileSync(path.join(__dirname,'../docs/index.html'),'utf8');
// UI copy must remain real HTML, including text in inactive templates.
assert.doesNotMatch(h,/<text\b|<use\b[^>]*href="#g\d+"/i);
assert.equal((h.match(/class="button-label"/g)||[]).length,2);
const models=[
 ['Джокер','9c4bc3a4f4'],['Джокер Железная Маска','e0a00371df'],
 ['Джокер Золотая Маска','e8d45e1a3f'],['Колобок','e8189ba327'],
 ['Матроскин','ea87ac9bd5'],['Панда','c50d50f029'],['Тигр','6f0934ddbf'],['Харли Квинн','55ee5a5ccd']
];
const buttons=[...h.matchAll(/<button class="choice" data-i="(\d)" aria-label="([^"]+)"[^>]*>[\s\S]*?<\/button>/g)];
assert.equal(buttons.length,models.length);
// Approved order of the eight detail frames, independent of the AR model ids.
assert.deepEqual(buttons.map(b=>Number(b[1])),[2,1,0,3,4,5,6,7]);
const plain=s=>s.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim().toUpperCase();
for(const [i,[name,asset]] of models.entries()){
 const btn=buttons.find(b=>+b[1]===i);
 assert.equal(btn[2],name);
 const check=markup=>assert.deepEqual([...markup.matchAll(/<img [^>]*src="([^"]+)"/g)].map(m=>m[1]),['assets/'+asset+'.png'],name);
 check(btn[0]);
 for(const role of ['active','rest','card','smallcard']){
   const markup=h.split('<template id="'+role+i+'">')[1].split('</template>')[0];
   check(markup);
   if(role==='active')assert.equal(plain(markup),name.replace(/^Джокер /,'').toUpperCase());
   if(role==='card'){
     assert.ok(plain(markup).startsWith(name.toUpperCase()));
     assert.match(markup,/<h2 class="copy model-title"/);
     assert.match(markup,/<p class="copy description"/);
     const fields=markup.match(/class="copy spec-name"/g)||[];
     assert.ok(fields.length>0);
     assert.equal(fields.length,(markup.match(/class="copy spec-value"/g)||[]).length);
   }
   if(role==='smallcard')assert.ok(markup.includes('<h2>'+name+'</h2>'));
 }
 assert.ok(fs.existsSync(path.join(__dirname,'../docs/assets',asset+'.png')));
}
console.log('8 approved models, names and photos OK');
