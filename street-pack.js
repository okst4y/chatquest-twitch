// Fixed, dated street photographs. Each year is the capture date published by
// the source, not a file upload date. No Google API or key is used.
const original='https://upload.wikimedia.org/wikipedia/commons/';
const thumbnail='https://thumb.wikimedia.org/wikipedia/commons/thumb/';
const commons='https://commons.wikimedia.org/wiki/File:';
const licenses={
 'CC BY 2.0':'https://creativecommons.org/licenses/by/2.0/',
 'CC BY 4.0':'https://creativecommons.org/licenses/by/4.0/',
 'CC BY-SA 2.0':'https://creativecommons.org/licenses/by-sa/2.0/',
 'CC BY-SA 3.0':'https://creativecommons.org/licenses/by-sa/3.0/',
 'CC BY-SA 4.0':'https://creativecommons.org/licenses/by-sa/4.0/',
 'CC0 1.0':'https://creativecommons.org/publicdomain/zero/1.0/',
 'Общественное достояние':'https://creativecommons.org/publicdomain/mark/1.0/'
};
// Order deliberately mixes years. Titles must not reveal the answer.
const records=[
 ['vn','2014','Хошимин, Вьетнам','Daderot','CC0 1.0','d/dc/Streets_in_Ho_Chi_Minh_City_-_DSC01072.JPG',true],
 ['us','2005','Фарго, США','Unimatic1140','Общественное достояние','4/4e/Fargo_Streets.JPG',false],
 ['kh','2019','Пномпень, Камбоджа','Adam Jones','CC BY-SA 2.0','1/1f/Street_Scene_-_Phnom_Penh_-_Cambodia_-_01_%2848322320627%29.jpg',true],
 ['fr','2008','Париж, Франция','Quinn Dombrowski','CC BY-SA 2.0','e/e5/Paris_street_scene_June_7%2C_2008.jpg',false],
 ['fi-night','2024','Хельсинки, Финляндия','JIP','CC BY-SA 4.0','1/14/Aleksanterinkatu_on_an_evening_in_January_2024.jpg',true],
 ['sg','2013','Сингапур','Karl Baron','CC BY 2.0','0/06/2013-01-22_Street_in_Singapore.jpg',false],
 ['uk','2020','Ромфорд, Великобритания','FenchurchAvenue','CC BY-SA 4.0','7/76/Gidea_Park_-_Parkway.jpg',true],
 ['ca','2015','Кеймбридж-Бей, Канада','CambridgeBayWeather','CC BY-SA 4.0','0/02/General_street_scene_02.JPG',true],
 ['gb','2009','Лондон, Великобритания','Aqwis','CC BY-SA 3.0','6/6e/LondonMarketScene2.jpg',false],
 ['ua','2012','Киев, Украина','Sharon Hahn Darlin','CC BY 2.0','0/0c/Kyiv_Ukraine_-_September_2012_street_scene.jpg',true],
 ['us-nc','2018','Саутерн-Пайнс, США','PreacherPoet','CC BY 4.0','0/02/StreetSceneSouPines.jpg',true],
 ['fi','2022','Хельсинки, Финляндия','Leonhard Lenz','CC0 1.0','9/98/Hietaniemenkatu_Helsinki_2022-09-19_01.jpg',true],
 ['br','2016','Сан-Паулу, Бразилия','Wilfredor','CC BY-SA 4.0','0/00/Street_with_parked_cars_seen_from_above%2C_S%C3%A3o_Paulo.jpg',true],
 ["jp-tokyo-04","2004","Токио, Япония","Rudolf Ammann","CC BY 2.0","a/aa/Street_scene_in_Tokyo.jpg",false],
 ["us-ny-04","2004","Нью-Йорк, США","Robert Parma","CC BY-SA 3.0","5/52/Times_Square_night_Sep_2004.jpg",true],
 ["jp-tokyo-06","2006","Токио, Япония","xlibber","CC BY 2.0","5/58/Tokyo_Streets_%282480980732%29.jpg",true],
 ["be-07","2007","Брюссель, Бельгия","Antonio Zugaldia","CC BY 2.0","c/cb/Brussels_street_sign_%281586430329%29.jpg",true],
 ["us-tx-10","2010","Грандью, США","Sdenny123","CC0 1.0","9/9d/Grandview_Street_Scene.jpg",true],
 ["us-ny-10","2010","Нью-Йорк, США","FaceMePLS","CC BY 2.0","d/d6/On_The_Streets_of_NYC_%284523458956%29.jpg",false],
 ["ma-10","2010","Танжер, Марокко","Adam Jones","CC BY-SA 3.0","9/95/Street_Scene_-_Medina_Old_City_-_Tangier_-_Morocco.jpg",true],
 ["ao-11","2011","Луанда, Ангола","Bryn Pinzgauer","CC BY 2.0","8/86/Luanda_street_scene_%286177573047%29.jpg",true],
 ["ru-spb-12","2012","Санкт-Петербург, Россия","Victorgrigas","CC BY-SA 3.0","c/cb/St._Petersburg_Street-2.jpg",true],
 ["ie-15","2015","Корк, Ирландия","Johan Jönsson (Julle)","CC BY-SA 4.0","d/d2/Street_in_Cork%2C_Ireland.jpg",false],
 ["jp-nagasaki-17","2017","Нагасаки, Япония","NevinThompson","CC BY-SA 4.0","e/e5/Street_scene_near_Nagasaki_Station%2C_July_2017.jpg",true],
 ["vn-hanoi-17","2017","Ханой, Вьетнам","Richard Mortel","CC BY 2.0","2/2f/Old_Quarter_street_scene%2C_Hanoi_%2810%29_%2837781458414%29.jpg",true],
 ["pt-21","2021","Лиссабон, Португалия","Šarūnas Burdulis","CC BY-SA 2.0","f/fa/Lisbon_%E2%80%9Cstreet_view%E2%80%9D_%2852127901363%29.jpg",true],
 ["market-23","2023","Уличный рынок","Wolltanz","CC BY-SA 4.0","2/23/Market_street.jpg",true],
 ["at-25","2025","Вена, Австрия","Sandor Somkuti","CC BY-SA 2.0","e/ef/Vienna_street_scene_%2854530366604%29.jpg",true],
 ["gb-25","2025","Лондон, Великобритания","No Swan So Fine","CC BY-SA 4.0","1/1b/Dane_Street%2C_Holborn%2C_August_2025.jpg",true]
];
export const STREET_PACK=records.map(([id,answer,caption,author,licenseName,path,thumb],i)=>{
 const name=path.split('/').at(-1),small=thumbnail+path+'/960px-'+name;
 const image=thumb?small:original+path;
 // Wikimedia moved some thumbnails to thumb.wikimedia.org; retain both hostnames.
 const imageAlternatives=thumb?[small.replace('thumb.wikimedia.org','upload.wikimedia.org'),...(id==='fi'?[]:[original+path])]:[small,small.replace('thumb.wikimedia.org','upload.wikimedia.org')];
 return {id:'street-'+id,mode:'year',media:'photo',provider:'commons',title:'Уличный кадр '+(i+1),answer,image,imageAlternatives,caption,credit:author+' · '+licenseName,license:licenses[licenseName],source:commons+name,hint:'',duration:45,points:100,penalty:5};
});
export function migrateStreetPack(s,createRound){
 if(s.streetPackVersion===2)return s;
 // Only remove the two original demo images; do not touch custom photos or scores.
 const legacy=l=>l.id==='y1'&&l.answer==='1969'&&l.image?.endsWith('/Aldrin_Apollo_11.jpg')||l.id==='y2'&&l.answer==='1903'&&l.image?.endsWith('/Wrightflyer.jpg');
 const old=s.levels.find(l=>l.id===s.round.levelId),replace=old&&legacy(old);
 s.levels=s.levels.filter(l=>!legacy(l));
 const existing=new Set(s.levels.map(l=>l.id));
 const pack=structuredClone(STREET_PACK).filter(l=>!existing.has(l.id));
 const insert=s.levels.findIndex(l=>l.mode==='year');
 if(insert<0)s.levels.push(...pack);else s.levels.splice(insert,0,...pack);
 if(replace)s.round=createRound(s.levels.find(l=>l.id===STREET_PACK[0].id)||s.levels.find(l=>l.mode==='year')||s.levels[0]);
 s.streetPackVersion=2;return s;
}
