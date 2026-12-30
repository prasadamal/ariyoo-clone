/**
 * Places for the trip form's suggestions, all over the world: every country, India's states, well-known regions,
 * and about 1,900 places people travel to. The 48 places with a full guide are in `destinations.ts`; these are
 * the light ones (a name, where it is, what kind of place it is, its currency).
 *
 * One place reads `Name#key=other names:kinds@latitude,longitude`, and places are parted by a semicolon.
 * - `#key` only where the name alone doesn't make the key (two places with one name: `Granada#granada-nicaragua`).
 *   A key is saved with journeys, so never change one that has been released.
 * - The first letter of each kind (see KINDS), the main one first: it suggests the type of journey.
 * - `*` in front: an area (Scotland, Rajasthan), which has no one position.
 * - In each country the best known come first: that is the order of the suggestions.
 *
 * Positions are to 0.01° (about a kilometre), from GeoNames' towns (CC BY 4.0) or a map.
 */
import { DESTINATIONS, getDestination, type DestinationKind } from './destinations';

export type Place = {
  key: string;
  name: string;
  /** The state, for places in India and those with a guide; '' elsewhere. */
  region: string;
  country: string;
  countryCode: string;
  kinds: DestinationKind[];
  /** Null for a country or an area: it has no one position. */
  lat: number | null;
  lng: number | null;
  currency: string;
  aliases?: string[];
  /** A country, a state or a region rather than one place. */
  area?: 'country' | 'state' | 'region';
};

const KINDS: Record<string, DestinationKind> = {
  t: 'trek', m: 'mountain', b: 'beach', i: 'island', c: 'city', h: 'heritage', s: 'spiritual', w: 'wildlife', d: 'desert', r: 'road',
};

/** India, state by state: the state as a place of its own (null where a guide or a place already has its name), then its places. */
const INDIA: [state: string, itself: string | null, places: string][] = [
  ['Andaman & Nicobar', null, `Havelock Island=swaraj dweep,havelock,radhanagar beach:ib@11.98,92.99; Neil Island=shaheed dweep:ib@11.83,93.04; Port Blair=sri vijaya puram,cellular
jail:ihc@11.67,92.74; Baratang Island:iw@12.12,92.78`],
  ['Andhra Pradesh', 'Andhra Pradesh=andhra:hb', `Visakhapatnam=vizag:bc@17.68,83.2; Araku Valley=araku:mr@18.33,82.87; Tirupati=tirumala,balaji:s@13.64,79.42; Vijayawada=amaravati:cs@16.51,80.65;
Gandikota:hd@14.81,78.28; Lepakshi:hs@13.8,77.61; Srisailam:s@16.07,78.87; Lambasingi:m@17.82,82.49; Belum Caves:h@15.1,78.11; Horsley
Hills:m@13.66,78.4; Puttaparthi:s@14.17,77.81; Rajahmundry=godavari:cs@17,81.8; Maredumilli:wr@17.59,81.72`],
  ['Arunachal Pradesh', 'Arunachal Pradesh=arunachal:mr', `Ziro Valley=ziro:mr@27.59,93.83; Mechuka=menchuka:m@28.6,94.13; Bomdila:m@27.26,92.42; Dirang:m@27.36,92.24; Namdapha=namdapha national
park:w@27.5,96.38; Pasighat:mr@28.07,95.33; Dong Valley=dong:m@28.17,97.04; Anini:m@28.79,95.9`],
  ['Assam', 'Assam:w', `Kaziranga=kaziranga national park:w@26.58,93.17; Guwahati=kamakhya:cs@26.18,91.75; Majuli=majuli island:iw@26.95,94.17; Manas National
Park=manas:w@26.66,91; Sivasagar=sibsagar:h@26.98,94.64; Tezpur:c@26.63,92.8; Jorhat:c@26.76,94.2; Dibrugarh:c@27.48,94.91; Haflong:m@25.16,93.02`],
  ['Bihar', 'Bihar:hs', `Bodh Gaya=bodhgaya,mahabodhi:s@24.7,84.99; Rajgir:sh@25.03,85.42; Nalanda:h@25.14,85.44; Patna:c@25.59,85.14; Vaishali:hs@25.99,85.13; Valmiki Tiger
Reserve=valmikinagar:w@27.33,83.93`],
  ['Chandigarh', null, `Chandigarh:c@30.74,76.79`],
  ['Chhattisgarh', 'Chhattisgarh:w', `Jagdalpur=bastar,chitrakote falls,chitrakote:wr@19.08,82.02; Raipur:c@21.23,81.63; Sirpur:hs@21.35,82.18; Mainpat:m@22.83,83.28; Kanger Valley=kanger
ghati:w@18.87,81.97`],
  ['Dadra and Nagar Haveli and Daman and Diu', null, `Diu:bih@20.71,70.98; Daman:b@20.41,72.83; Silvassa:c@20.27,73`],
  ['Delhi', null, `Delhi=new delhi,old delhi,chandni chowk,red fort:ch@28.61,77.21`],
  ['Goa', null, `Panaji=panjim,fontainhas:ch@15.5,73.83; Dudhsagar Falls=dudhsagar:w@15.31,74.31`],
  ['Gujarat', 'Gujarat:hd', `Rann of Kutch=rann,kutch,dhordo,white rann,rann utsav:dr@23.83,69.65; Gir National Park=gir,sasan gir:w@21.17,70.6; Dwarka:s@22.24,68.97;
Somnath:sb@20.89,70.4; Ahmedabad=amdavad,sabarmati:ch@23.03,72.59; Statue of Unity=kevadia,ekta nagar:hw@21.84,73.72; Bhuj:hd@23.25,69.67;
Vadodara=baroda:ch@22.3,73.21; Saputara:m@20.58,73.75; Palitana=shatrunjaya:s@21.53,71.82; Champaner Pavagadh=champaner,pavagadh:hs@22.49,73.53;
Modhera=modhera sun temple:h@23.58,72.13; Patan=rani ki vav:h@23.85,72.13; Surat:c@21.2,72.83; Lothal:h@22.52,72.25; Dholavira:h@23.89,70.21;
Junagadh=girnar:hs@21.52,70.46; Velavadar=blackbuck national park:w@22.05,72.02; Mandvi=mandvi beach:b@22.83,69.35; Polo Forest:tr@24,73.28;
Ambaji:s@24.33,72.85; Rajkot:c@22.29,70.79; Shivrajpur Beach:b@22.33,68.95`],
  ['Haryana', 'Haryana:h', `Kurukshetra:s@29.97,76.88; Gurugram=gurgaon:c@28.46,77.03; Morni Hills=morni:m@30.7,77.09; Sultanpur Bird Sanctuary:w@28.46,76.89`],
  ['Himachal Pradesh', 'Himachal Pradesh=himachal,hp:mr', `Shimla=simla,kufri:m@31.1,77.17; Kasol=manikaran:tm@32.01,77.31; Parvati Valley=tosh,malana,kalga,pulga:tm@32.02,77.45; Dalhousie:m@32.55,75.95;
Khajjiar:m@32.55,76.06; Kasauli:m@30.9,76.97; Bir Billing=bir,billing:m@32.05,76.72; Jibhi=tirthan,tirthan valley,banjar:m@31.59,77.36;
Kinnaur=kalpa,sangla,chitkul:mr@31.42,78.26; Kullu=bhuntar:m@31.96,77.11; Naggar:mh@32.14,77.17; Chamba:mh@32.56,76.13;
Bharmour=manimahesh:ts@32.44,76.54; Lahaul=keylong,jispa,sissu:mr@32.57,77.03; Barot Valley=barot:m@32.04,76.85; Great Himalayan National
Park=ghnp:tw@31.75,77.45; Bijli Mahadev:st@31.92,77.13; Narkanda=hatu peak:m@31.26,77.46; Solan:m@30.91,77.11; Nahan=renuka lake,renuka:m@30.56,77.29;
Beas Kund:t@32.36,77.09; Bhrigu Lake:t@32.3,77.24; Pin Parvati Pass:t@31.85,77.85; Kareri Lake:t@32.32,76.27; Tabo=dhankar,pin valley:sm@32.09,78.38;
Chail:m@30.97,77.2; Kangra:sh@32.09,76.26; Palampur:m@32.11,76.56; Pong Dam=maharana pratap sagar:w@31.98,75.95; Shoja=jalori pass,serolsar
lake:tm@31.53,77.37; Deo Tibba Base Camp:t@32.2,77.36; Shrikhand Mahadev:ts@31.65,77.68; Churdhar:ts@30.87,77.48`],
  ['Jammu & Kashmir', 'Jammu and Kashmir=kashmir,jammu & kashmir,j&k:m', `Srinagar=dal lake:mc@34.09,74.81; Gulmarg:m@34.05,74.38; Pahalgam=betaab valley,aru valley:m@34.01,75.32; Sonamarg=sonmarg:m@34.3,75.29; Vaishno
Devi=katra:s@32.99,74.93; Jammu:cs@32.74,74.86; Patnitop:m@33.09,75.33; Amarnath=amarnath cave:st@34.21,75.5; Gurez Valley=gurez,dawar:mr@34.63,74.84;
Doodhpathri:m@33.85,74.56; Yusmarg:m@33.83,74.67; Bhaderwah:m@32.98,75.72; Tarsar Marsar:t@34.14,75.15; Lolab Valley=lolab:m@34.5,74.4;
Kishtwar=warwan valley:tm@33.31,75.77`],
  ['Jharkhand', 'Jharkhand:w', `Ranchi=dassam falls,hundru falls:c@23.34,85.31; Deoghar=baidyanath:s@24.49,86.7; Netarhat:m@23.48,84.27; Betla National Park=betla:w@23.87,84.19;
Parasnath=shikharji:st@23.96,86.13; Jamshedpur:c@22.8,86.19`],
  ['Karnataka', 'Karnataka:h', `Bengaluru=bangalore:c@12.97,77.59; Mysuru=mysore,mysore palace:hc@12.3,76.64; Chikmagalur=chikkamagaluru,mullayanagiri:m@13.32,75.77;
Badami=aihole,pattadakal:h@15.91,75.68; Udupi=malpe,manipal:sb@13.33,74.75; Mangaluru=mangalore:bc@12.92,74.86; Murudeshwar=murdeshwar:sb@14.09,74.48;
Bandipur=bandipur national park:w@11.67,76.63; Nagarhole=kabini,rajiv gandhi national park:w@11.96,76.28; Dandeli:wr@15.27,74.62; Jog
Falls=jog:w@14.23,74.81; Agumbe:w@13.51,75.09; Shravanabelagola:s@12.86,76.49; Belur and Halebidu=belur,halebidu,halebid:h@13.16,75.86;
Vijayapura=bijapur,gol gumbaz:h@16.82,75.72; Nandi Hills:m@13.37,77.68; Sakleshpur:m@12.94,75.78; Kudremukh:tm@13.22,75.25; Kumara Parvatha=kukke
subramanya:ts@12.66,75.69; Dharmasthala:s@12.95,75.38; Sirsi=yana:w@14.62,74.84; Karwar:b@14.81,74.13; Kudle Beach:b@14.53,74.31; Bidar:h@17.91,77.52;
Kalaburagi=gulbarga:h@17.34,76.84; Hubballi=hubli:c@15.35,75.13; Kodachadri:t@13.86,74.87; Skandagiri:t@13.42,77.68; Savandurga:t@12.92,77.29; Bhadra
Tiger Reserve=bhadra:w@13.7,75.64; Netrani Island=netrani:iw@14.02,74.33; Sringeri:s@13.42,75.25`],
  ['Kerala', 'Kerala=keralam,gods own country:bw', `Wayanad=kalpetta,chembra peak,sulthan bathery:mw@11.61,76.08; Alappuzha=alleppey:b@9.49,76.33; Kochi=cochin,fort kochi:ch@9.96,76.24;
Thekkady=periyar,kumily:w@9.6,77.17; Thiruvananthapuram=trivandrum:cb@8.49,76.95; Kovalam:b@8.4,76.98; Kumarakom:w@9.62,76.43;
Athirappilly=athirapally falls:w@10.28,76.57; Vagamon:m@9.69,76.9; Kozhikode=calicut:bc@11.25,75.78; Kannur=theyyam:bh@11.87,75.36; Bekal=bekal
fort:hb@12.39,75.03; Thrissur=thrissur pooram:ch@10.52,76.22; Guruvayur:s@10.59,76.04; Sabarimala:s@9.43,77.08; Silent Valley=silent valley national
park:w@11.13,76.42; Ponmudi:m@8.76,77.12; Kollam=munroe island,ashtamudi:bw@8.88,76.58; Palakkad=nelliyampathy:mh@10.77,76.65; Idukki=idukki
dam:mw@9.85,76.97; Eravikulam=eravikulam national park,anamudi:w@10.17,77.05; Agasthyarkoodam=agasthyamalai:t@8.62,77.25; Marari
Beach=mararikulam:b@9.6,76.3; Gavi:w@9.44,77.17; Meesapulimala:t@10.1,77.2; Nilambur:w@11.27,76.23`],
  ['Ladakh', null, `Pangong Lake=pangong tso,pangong:m@33.76,78.66; Nubra Valley=nubra,diskit,hunder,turtuk:md@34.58,77.5; Tso Moriri=korzok:mw@32.9,78.31;
Zanskar=padum,phugtal:mt@33.47,76.88; Kargil=drass:mr@34.56,76.13; Hanle=umling la:md@32.79,79; Lamayuru:sm@34.28,76.77; Khardung La:mr@34.28,77.6;
Stok Kangri:t@33.99,77.44; Hemis=hemis national park,rumbak:sw@33.91,77.7; Kang Yatse:t@33.74,77.55; Sham Valley=likir,alchi:ts@34.26,77.2`],
  ['Lakshadweep', null, `Lakshadweep=agatti,bangaram,kavaratti,kadmat:ib@10.57,72.64; Minicoy:ib@8.29,73.06`],
  ['Madhya Pradesh', 'Madhya Pradesh=mp:wh', `Khajuraho:h@24.85,79.93; Kanha=kanha national park:w@22.33,80.61; Bandhavgarh=bandhavgarh national park:w@23.69,81.02; Pench=pench national
park:w@21.72,79.3; Gwalior:h@26.23,78.17; Orchha:h@25.35,78.64; Ujjain=mahakal,mahakaleshwar:s@23.18,75.78; Indore:c@22.72,75.83; Bhopal:c@23.25,77.4;
Sanchi:hs@23.48,77.74; Mandu=mandav:h@22.33,75.4; Pachmarhi:m@22.47,78.43; Omkareshwar:s@22.24,76.15; Maheshwar:hs@22.18,75.59;
Jabalpur=bhedaghat,marble rocks:c@23.17,79.95; Panna=panna national park:w@24.72,80.19; Amarkantak:s@22.67,81.76; Bhimbetka:h@22.94,77.61;
Chitrakoot:s@25.18,80.85; Satpura=satpura national park,madhai:w@22.56,78.13; Kuno=kuno national park:w@25.75,77.13; Chanderi:h@24.71,78.14;
Shivpuri:h@25.42,77.66`],
  ['Maharashtra', 'Maharashtra:h', `Pune:c@18.52,73.86; Lonavala=khandala,lonavla,karla caves:m@18.75,73.41; Mahabaleshwar=panchgani:m@17.56,73.4; Nashik=nasik,trimbakeshwar,sula
vineyards:sc@20,73.79; Shirdi=sai baba:s@19.77,74.48; Ajanta Caves=ajanta:h@20.55,75.7; Ellora Caves=ellora,grishneshwar:h@20.03,75.18; Chhatrapati
Sambhajinagar=aurangabad:h@19.88,75.34; Alibaug=alibag:b@18.65,72.88; Matheran:m@18.98,73.27; Tadoba=tadoba national park,chandrapur:w@20.25,79.38;
Kolhapur=mahalakshmi:sh@16.7,74.23; Ganpatipule:sb@17.15,73.27; Ratnagiri:b@16.99,73.31; Tarkarli=malvan,sindhudurg:b@16.03,73.49;
Nagpur:c@21.15,79.08; Igatpuri:m@19.7,73.56; Kaas Plateau=satara,kaas:mw@17.72,73.82; Harishchandragad:t@19.39,73.78; Kalsubai:t@19.6,73.71;
Rajmachi:t@18.83,73.4; Raigad Fort=raigad:th@18.24,73.44; Pratapgad:h@17.94,73.58; Lonar Lake=lonar:w@19.98,76.51; Pandharpur:s@17.68,75.33;
Panhala:h@16.81,74.11; Amboli:mw@15.96,74; Bhimashankar:ts@19.07,73.54; Dapoli=murud harnai:b@17.76,73.19; Kashid:b@18.44,72.9; Murud
Janjira=janjira:hb@18.3,72.96; Diveagar=shrivardhan,harihareshwar:b@18.17,72.99; Torna Fort:t@18.28,73.62; Rajgad:t@18.25,73.68;
Sinhagad=sinhgad:ht@18.37,73.76; Kolad:rw@18.42,73.3; Toranmal:m@21.73,74.41; Chikhaldara=melghat:mw@21.4,77.32; Bhandardara:mt@19.54,73.76; Devkund
Waterfall:t@18.45,73.4; Lohagad:t@18.71,73.48; Elephanta Caves=elephanta:h@18.96,72.93; Harihar Fort:t@19.9,73.47; Sandhan Valley:t@19.52,73.69`],
  ['Manipur', 'Manipur:m', `Imphal=loktak,loktak lake:cw@24.81,93.94; Dzukou Valley=dzukou:t@25.55,94.08; Moreh:r@24.25,94.3`],
  ['Meghalaya', null, `Shillong:mc@25.57,91.88; Cherrapunji=sohra,nongriat,living root bridges:wt@25.28,91.72; Dawki=umngot,shnongpdeng:w@25.19,92.02;
Mawsynram:w@25.3,91.58; Mawlynnong:w@25.2,91.92; Nongkhnum=nongstoin:w@25.52,91.26; Garo Hills=tura:w@25.51,90.2`],
  ['Mizoram', 'Mizoram:m', `Aizawl:mc@23.73,92.72; Champhai=phawngpui:m@23.47,93.33; Reiek:mt@23.69,92.6`],
  ['Nagaland', 'Nagaland:m', `Kohima=hornbill festival,kisama:mh@25.67,94.11; Khonoma:m@25.65,94.02; Dimapur:c@25.91,93.72; Mon=longwa:mh@26.74,95.06; Mokokchung:m@26.32,94.52`],
  ['Odisha', 'Odisha=orissa:sb', `Puri=jagannath:sb@19.8,85.82; Konark=konark sun temple:h@19.89,86.09; Bhubaneswar=lingaraj:cs@20.27,85.83; Chilika
Lake=chilika,satapada:w@19.72,85.32; Gopalpur=gopalpur on sea:b@19.26,84.91; Simlipal=similipal:w@21.83,86.33; Bhitarkanika:w@20.72,86.87;
Koraput=deomali,jeypore:m@18.81,82.71; Daringbadi:m@19.9,84.13; Cuttack:c@20.46,85.88; Satkosia:w@20.58,84.82; Sambalpur=hirakud:h@21.47,83.98;
Rayagada:m@19.17,83.41`],
  ['Puducherry', null, `Karaikal:sb@10.92,79.83; Yanam:c@16.73,82.21; Mahe:b@11.7,75.54`],
  ['Punjab', 'Punjab:s', `Amritsar=golden temple,wagah,wagah border,harmandir sahib:sh@31.62,74.88; Anandpur Sahib:s@31.24,76.5; Ludhiana:c@30.91,75.85; Patiala:h@30.34,76.39;
Jalandhar:c@31.33,75.58; Pathankot:c@32.27,75.65; Kartarpur Corridor=dera baba nanak:s@32.03,75.03; Bathinda:h@30.21,74.94`],
  ['Rajasthan', 'Rajasthan:hd', `Jodhpur=mehrangarh:hc@26.27,73.01; Pushkar=ajmer,ajmer sharif:s@26.49,74.55; Ranthambore=ranthambhore,sawai madhopur:w@26.02,76.5; Mount Abu=mt
abu,dilwara:m@24.59,72.71; Bikaner=karni mata:hd@28.02,73.31; Chittorgarh=chittor:h@24.89,74.62; Kumbhalgarh=ranakpur:h@25.15,73.58;
Bharatpur=keoladeo:wh@27.22,77.49; Bundi:h@25.44,75.64; Sariska=alwar,bhangarh:w@27.32,76.44; Shekhawati=mandawa,nawalgarh:h@28.05,75.15; Khatu
Shyam=khatu:s@27.36,75.4; Ajmer Sharif Dargah:s@26.46,74.63; Nathdwara:s@24.94,73.82; Barmer:d@25.75,71.39; Kota:c@25.18,75.84; Osian:dh@26.72,72.9;
Jawai=jawai bandh,bera:w@25.1,73.16; Sambhar Lake=sambhar:wd@26.92,75.2; Abhaneri=chand baori:h@27.01,76.61; Khimsar:dh@27.05,73.4;
Neemrana:h@27.99,76.38; Dungarpur=banswara:h@23.84,73.71; Tal Chhapar:w@27.8,74.43; Longewala=tanot mata,tanot:dr@27.53,70.16; Desert National
Park:dw@26.79,70.6`],
  ['Sikkim', null, `Pelling=khecheopalri:ms@27.3,88.24; Lachung=yumthang valley,yumthang,zero point:m@27.69,88.74; Lachen=gurudongmar,gurudongmar lake:m@27.72,88.55;
Namchi=ravangla:ms@27.16,88.36; Nathula=nathu la,tsomgo lake,changu lake:mr@27.39,88.83; Zuluk=silk route:mr@27.25,88.78; Dzongu:mt@27.52,88.48;
Yuksom:tm@27.37,88.22`],
  ['Tamil Nadu', 'Tamil Nadu=tamilnadu:hs', `Chennai=madras:cb@13.08,80.27; Ooty=udhagamandalam,nilgiris:m@11.41,76.7; Kodaikanal=kodai:m@10.24,77.49; Coonoor:m@11.35,76.79;
Kotagiri:m@11.42,76.86; Madurai=meenakshi temple:sh@9.92,78.12; Rameswaram=dhanushkodi,rameshwaram:sb@9.29,79.31; Kanyakumari=kanniyakumari,cape
comorin:bs@8.09,77.54; Mahabalipuram=mamallapuram:hb@12.62,80.19; Thanjavur=tanjore,brihadeeswarar:h@10.79,79.14;
Tiruchirappalli=trichy,srirangam:s@10.82,78.7; Yercaud:m@11.78,78.21; Valparai:mw@10.33,76.95; Mudumalai=masinagudi:w@11.57,76.64;
Chettinad=karaikudi:h@10.07,78.78; Coimbatore=isha,adiyogi:cs@11.01,76.97; Tiruvannamalai=arunachala:s@12.23,79.07; Kanchipuram:s@12.84,79.7;
Yelagiri:m@12.58,78.64; Kumbakonam:s@10.96,79.39; Chidambaram=pichavaram:s@11.4,79.69; Tranquebar=tharangambadi:hb@11.03,79.85;
Velankanni=vailankanni:s@10.68,79.83; Vellore:h@12.92,79.13; Courtallam=kutralam:w@8.93,77.28; Hogenakkal:w@12.12,77.78; Tiruchendur:sb@8.5,78.12;
Palani:s@10.45,77.52; Kolli Hills:mr@11.25,78.34; Meghamalai:m@9.69,77.4; Manapad:b@8.38,78.06; Tirunelveli:s@8.73,77.68; Point
Calimere=kodikkarai:w@10.29,79.86; Gingee:h@12.25,79.42; Topslip=anamalai:w@10.47,76.84`],
  ['Telangana', 'Telangana:h', `Hyderabad=charminar,golconda,ramoji film city:ch@17.38,78.46; Warangal=ramappa temple:h@18,79.58; Nagarjuna Sagar:h@16.58,79.31;
Bhadrachalam:s@17.67,80.89; Yadadri=yadagirigutta:s@17.59,78.95; Ananthagiri Hills=vikarabad:mt@17.31,77.86; Laknavaram:w@18.15,80.07; Kuntala
Waterfall:w@19.21,78.49; Medak:h@18.05,78.26`],
  ['Tripura', 'Tripura:h', `Agartala=neermahal:ch@23.84,91.28; Unakoti:h@24.32,92.07; Jampui Hills:m@23.97,92.28; Udaipur Tripura=tripura sundari:s@23.53,91.48`],
  ['Uttar Pradesh', 'Uttar Pradesh=up:hs', `Agra=taj mahal,agra fort:hc@27.18,78.02; Lucknow:ch@26.84,80.92; Ayodhya=ram mandir:s@26.8,82.2; Mathura=vrindavan,govardhan,barsana:s@27.5,77.67;
Prayagraj=allahabad,triveni sangam,kumbh:s@25.44,81.85; Fatehpur Sikri:h@27.09,77.66; Sarnath:sh@25.38,83.02; Dudhwa=dudhwa national
park:w@28.5,80.66; Jhansi:h@25.46,78.58; Kushinagar:s@26.74,83.89; Noida:c@28.58,77.33; Chunar:h@25.13,82.88; Gorakhpur:s@26.77,83.37;
Bateshwar:s@26.94,78.54; Pilibhit Tiger Reserve=pilibhit,chuka beach:w@28.63,79.8`],
  ['Uttarakhand', 'Uttarakhand=uttaranchal,garhwal,kumaon:mt', `Nainital:m@29.39,79.45; Mussoorie=landour,kempty falls:m@30.45,78.07; Haridwar=har ki pauri:s@29.95,78.16; Auli:m@30.53,79.57; Kedarnath=kedarnath
temple:st@30.73,79.07; Badrinath=mana village,mana:s@30.74,79.49; Char Dham=chardham:sr@30.73,79.07; Gangotri=gaumukh,gomukh:st@30.99,78.94;
Yamunotri=janki chatti:st@31.01,78.46; Chopta=tungnath,chandrashila,deoriatal:t@30.48,79.17; Dehradun:c@30.32,78.03; Almora=kasar devi:m@29.6,79.66;
Ranikhet:m@29.64,79.43; Munsiyari=khaliya top:m@30.07,80.24; Kausani:m@29.84,79.6; Lansdowne:m@29.84,78.68; Tehri=tehri lake,new
tehri,kanatal:m@30.39,78.48; Rajaji National Park=rajaji:w@30.05,78.17; Binsar:mw@29.7,79.75; Mukteshwar:m@29.47,79.65;
Bhimtal=naukuchiatal,sattal:m@29.35,79.55; Hemkund Sahib=hemkund:st@30.7,79.62; Joshimath=jyotirmath:mt@30.56,79.56; Adi Kailash=om
parvat,dharchula:st@30.32,80.63; Dayara Bugyal:t@30.84,78.55; Pindari Glacier=pindari:t@30.26,80; Roopkund=bedni bugyal,ali bugyal:t@30.26,79.73; Nag
Tibba:t@30.59,78.15; Phulara Ridge:t@31.05,78.27; Bali Pass:t@31.07,78.38; Rupin Pass:t@31.36,78.13; Chakrata=tiger falls:m@30.7,77.86;
Gopeshwar=rudranath:st@30.41,79.32; Pithoragarh=lipulekh:mr@29.58,80.21; Harsil=dharali:m@31.04,78.74; Panch
Kedar=madhyamaheshwar,kalpeshwar:st@30.64,79.22; Pangot:mw@29.43,79.41; Jageshwar:s@29.64,79.85; Champawat=lohaghat,mayawati:ms@29.34,80.08; Milam
Glacier=milam:t@30.43,80.15; Kartik Swami:st@30.36,79.12`],
  ['West Bengal', 'West Bengal=bengal:h', `Kolkata=calcutta,victoria memorial,howrah:ch@22.56,88.36; Sundarbans=sunderbans:w@21.94,88.9; Kalimpong Крукети=lava,lolegaon:m@27.06,88.46;
Digha=mandarmani:b@21.63,87.52; Dooars=jaldapara,gorumara,lataguri:w@26.84,88.83; Shantiniketan=santiniketan,bolpur:h@23.68,87.68;
Siliguri:c@26.71,88.43; Kurseong:m@26.88,88.28; Murshidabad:h@24.18,88.27; Bishnupur:h@23.07,87.32; Mirik:m@26.89,88.19;
Mayapur=nabadwip:s@23.42,88.39; Tarapith:s@24.11,87.8; Purulia=ayodhya hills:mr@23.33,86.37; Bakkhali:b@21.56,88.26; Gangasagar=sagar
island:s@21.65,88.07; Cooch Behar:h@26.32,89.45`],
];

/** The other countries: code, name, currency, what they are known for, other names, places. */
const COUNTRIES: [code: string, name: string, currency: string, kinds: string, otherNames: string, places: string][] = [
  ['IN', 'India', 'INR', 'hs', 'bharat', `*Northeast India=north east india,north east,seven sisters india:mw; *South India:h; *North India:h; *Himalayas=indian himalayas:mt; *Western Ghats:mw`],
  ['NP', 'Nepal', 'NPR', 'mt', '', `Pokhara=phewa lake,sarangkot:m@28.27,83.97; Chitwan National Park=chitwan,sauraha:w@27.58,84.5; Lumbini:s@27.48,83.28; Bhaktapur:h@27.67,85.43;
Mustang=upper mustang,lo manthang,jomsom:mr@29.18,83.96; Langtang Valley=langtang:t@28.21,85.52; Nagarkot:m@27.72,85.52; Manaslu
Circuit=manaslu:t@28.55,84.7; Gosaikunda:ts@28.08,85.41; Rara Lake:tm@29.53,82.09; Bandipur#bandipur-nepal:h@27.94,84.41; Mardi Himal:t@28.46,83.93;
Gokyo Lakes=gokyo:t@27.95,86.69; Tilicho Lake=tilicho:t@28.69,83.86; Janakpur=janakpurdham:s@26.73,85.93; Bardiya National Park=bardia:w@28.39,81.5;
Phoksundo Lake=dolpo,dolpa:t@29.19,82.95; Island Peak=imja tse:t@27.92,86.94`],
  ['BT', 'Bhutan', 'BTN', 'mh', '', `Paro=tigers nest,taktsang:sm@27.43,89.41; Thimphu:c@27.47,89.64; Punakha:h@27.59,89.88; Bumthang=jakar:s@27.55,90.75; Phobjikha
Valley=gangtey:w@27.46,90.18; Haa Valley:m@27.39,89.28; Phuentsholing:c@26.86,89.39`],
  ['LK', 'Sri Lanka', 'LKR', 'bh', '', `Colombo:c@6.94,79.85; Kandy=temple of the tooth:hs@7.29,80.63; Ella=nine arch bridge:m@6.87,81.05; Sigiriya=dambulla:h@7.96,80.76;
Galle=unawatuna:hb@6.05,80.21; Mirissa=weligama:b@5.98,80.43; Nuwara Eliya=horton plains:m@6.97,80.78; Yala National Park=yala:w@6.37,81.52;
Trincomalee=nilaveli:b@8.58,81.23; Arugam Bay:b@6.84,81.83; Anuradhapura:h@8.31,80.41; Polonnaruwa:h@7.94,81; Jaffna:h@9.67,80.01;
Bentota=hikkaduwa:b@6.43,80; Negombo:b@7.21,79.84; Adams Peak=sri pada:ts@6.81,80.5; Udawalawe:w@6.44,80.89`],
  ['BD', 'Bangladesh', 'BDT', 'h', '', `Cox’s Bazar:b@21.44,92.01; Dhaka:c@23.71,90.41; Sylhet=sreemangal,srimangal:m@24.9,91.87; Saint Martin's Island=st martin:ib@20.62,92.32; Sajek
Valley=sajek:m@23.38,92.29; Bandarban=nilgiri:m@22.2,92.22; Rangamati=kaptai lake:m@22.64,92.19; Chattogram=chittagong:c@22.34,91.83;
Paharpur:h@25.03,88.98; Kuakata:b@21.82,90.12`],
  ['PK', 'Pakistan', 'PKR', 'mh', '', `Lahore:h@31.56,74.35; Hunza Valley=hunza,karimabad:m@36.32,74.65; Skardu=deosai,shigar:m@35.3,75.63; Islamabad:c@33.72,73.04; Karachi:c@24.86,67.01;
Swat Valley=swat,mingora,kalam:m@35.22,72.43; Fairy Meadows=nanga parbat:t@35.39,74.58; Mohenjo-daro:h@27.33,68.14; Naran Kaghan=naran,saif ul
malook:m@34.91,73.65; Peshawar:h@34.01,71.58; Multan:sh@30.2,71.48; Murree:m@33.91,73.39; Gilgit:m@35.92,74.31; K2 Base Camp=concordia:t@35.74,76.51;
Taxila:h@33.75,72.84; Nankana Sahib:s@31.45,73.71`],
  ['MV', 'Maldives', 'MVR', 'ib', '', `Malé=hulhumale:c@4.18,73.51; Maafushi:ib@3.94,73.49; Baa Atoll=hanifaru bay:iw@5.18,73; Ari Atoll=south ari,dhigurah:iw@3.87,72.83;
Thulusdhoo:ib@4.37,73.65; Addu Atoll=addu city:i@-0.63,73.16; Fuvahmulah:iw@-0.3,73.42`],
  ['AF', 'Afghanistan', 'AFN', 'h', '', `Bamyan=band-e amir:h@34.82,67.83; Kabul:c@34.53,69.17; Herat:h@34.35,62.2`],
  ['CN', 'China', 'CNY', 'ch', '', `Beijing=peking,forbidden city:ch@39.91,116.4; Great Wall of China=great wall,badaling,mutianyu:h@40.43,116.57; Shanghai=the bund:c@31.22,121.46;
Xi’an=xian,terracotta army:h@34.26,108.93; Guilin=yangshuo,li river:w@25.28,110.3; Chengdu=giant pandas:cw@30.67,104.07; Zhangjiajie=avatar
mountains:mw@29.13,110.48; Hangzhou=west lake:c@30.29,120.16; Suzhou:h@31.3,120.6; Guangzhou=canton:c@23.12,113.25; Shenzhen:c@22.55,114.07;
Lijiang=tiger leaping gorge,jade dragon:hm@26.87,100.22; Dali:h@25.61,100.27; Shangri-La:m@27.83,99.7; Huangshan=yellow mountain:mt@29.71,118.31;
Jiuzhaigou:w@33.26,103.92; Harbin=ice festival:c@45.75,126.65; Chongqing=hotpot city:c@29.56,106.56; Lhasa=potala palace:sm@29.65,91.1; Mount
Kailash=kailash mansarovar,kailash,mansarovar:st@31.07,81.31; Kunming=stone forest:c@25.04,102.72; Dunhuang=mogao caves:dh@40.14,94.66;
Sanya=hainan:b@18.25,109.51; Xiamen=gulangyu:cb@24.48,118.08; Qingdao:b@36.06,120.38; Nanjing:h@32.06,118.78; Pingyao:h@37.2,112.18; Luoyang=longmen
grottoes,shaolin:h@34.62,112.45; Leshan=emeishan,mount emei:s@29.56,103.76; Kashgar:hd@39.47,75.99; Ürümqi=tianchi:c@43.8,87.6; Zhangye=rainbow
mountains,danxia:d@38.93,100.45; Datong=yungang:h@40.09,113.29; Wuhan:c@30.58,114.27; Changsha:c@28.2,112.97; Fenghuang:h@27.95,109.6;
Putuoshan:si@30.01,122.39; Everest Base Camp Tibet=rongbuk:m@28.14,86.85; Mount Tai=taishan:st@36.25,117.1; *Tibet=xizang:ms; *Yunnan:m; *Sichuan:w;
*Inner Mongolia:d`],
  ['HK', 'Hong Kong', 'HKD', 'c', '', `Victoria Peak:m@22.28,114.15; Lantau Island=big buddha,ngong ping,hong kong disneyland:is@22.26,113.94`],
  ['MO', 'Macau', 'MOP', 'ch', '', ``],
  ['TW', 'Taiwan', 'TWD', 'cm', '', `Taipei=taipei 101:c@25.05,121.53; Taroko Gorge=taroko,hualien:wt@24.16,121.49; Jiufen:h@25.11,121.84; Sun Moon Lake:w@23.87,120.92;
Alishan:m@23.51,120.8; Kaohsiung:c@22.62,120.31; Tainan:h@22.99,120.21; Taichung:c@24.15,120.68; Kenting:b@21.95,120.8`],
  ['JP', 'Japan', 'JPY', 'chm', '', `Tokyo=shibuya,shinjuku,asakusa:c@35.69,139.69; Kyoto=arashiyama,fushimi inari:hs@35.02,135.75; Osaka=dotonbori,universal studios japan:c@34.69,135.5;
Mount Fuji=fuji,fujisan,kawaguchiko:mt@35.36,138.73; Hiroshima=miyajima,itsukushima:h@34.4,132.45; Nara:h@34.69,135.8; Hakone:m@35.19,139.03;
Hokkaido=biei,furano:w@43.46,142.47; Sapporo:c@43.07,141.35; Niseko:m@42.8,140.69; Okinawa=naha,ishigaki,miyako:ib@26.34,127.8;
Kanazawa:h@36.6,136.62; Takayama=shirakawa-go,shirakawago:h@36.13,137.25; Nikko:sm@36.75,139.62; Kamakura=enoshima:hb@35.32,139.55;
Yokohama:c@35.43,139.65; Fukuoka=hakata:c@33.6,130.42; Nagoya=ghibli park:c@35.18,136.91; Kobe:c@34.69,135.18; Nagasaki:h@32.75,129.88; Kumano
Kodo=wakayama,koyasan:ts@33.84,135.77; Yakushima:it@30.35,130.51; Nagano=snow monkeys,jigokudani,hakuba:m@36.65,138.18;
Matsumoto=kamikochi:hm@36.23,137.97; Hakodate:c@41.78,140.74; Kagoshima=sakurajima:c@31.57,130.55; Beppu=yufuin:w@33.28,131.5; Naoshima:i@34.46,134;
Himeji:h@34.82,134.7; Otaru:c@43.19,141; Tateyama Kurobe=alpine route:m@36.57,137.6; Shimanami Kaido=onomichi:r@34.41,133.2; Tokyo Disney Resort=tokyo
disneyland,disneysea:c@35.63,139.88; Aomori=nebuta:c@40.82,140.73; Kumamoto=aso,mount aso:hw@32.81,130.69; Matsuyama=dogo onsen:h@33.84,132.77;
*Kyushu:w; *Shikoku=shikoku pilgrimage:s; *Tohoku:w; *Japanese Alps:m`],
  ['KR', 'South Korea', 'KRW', 'c', '', `Seoul=myeongdong,gangnam:c@37.57,126.98; Busan:cb@35.1,129.03; Jeju Island=jeju,hallasan:iw@33.38,126.55; Gyeongju:h@35.84,129.21; Nami
Island:w@37.79,127.53; Seoraksan=sokcho:tm@38.12,128.47; Incheon:c@37.46,126.71; Jeonju:h@35.82,127.15; Gangneung:b@37.75,128.87;
DMZ=panmunjom:h@37.96,126.68; Suwon:h@37.28,127.03; Andong=hahoe:h@36.57,128.73`],
  ['KP', 'North Korea', 'USD', 'c', '', ``],
  ['MN', 'Mongolia', 'MNT', 'dw', '', `Ulaanbaatar:c@47.92,106.92; Gobi Desert=gobi,dalanzadgad:d@43.57,104.43; Khovsgol Lake=khuvsgul:w@51.1,100.5; Terelj=gorkhi-terelj:w@47.98,107.46;
Karakorum#karakorum-mongolia=kharkhorin:h@47.2,102.83; Bayan-Ulgii=eagle festival:m@48.97,89.97`],
  ['TH', 'Thailand', 'THB', 'bc', '', `Bangkok=khao san road,sukhumvit:c@13.75,100.5; Phuket=patong:bi@7.89,98.4; Chiang Mai=doi suthep:cs@18.79,98.98; Krabi=railay,ao nang:b@8.07,98.91;
Phi Phi Islands=phi phi,koh phi phi,maya bay:ib@7.74,98.77; Koh Samui=ko samui:ib@9.51,100.01; Koh Phangan=full moon party:ib@9.74,100.03; Koh
Tao:ib@10.1,99.84; Pattaya:b@12.93,100.88; Ayutthaya:h@14.35,100.58; Chiang Rai=white temple,golden triangle:hm@19.91,99.83; Pai=mae hong son
loop:m@19.36,98.44; Kanchanaburi=erawan falls,river kwai:hw@14,99.55; Hua Hin:b@12.57,99.96; Koh Lanta=ko lanta:ib@7.62,99.04; Khao Sok=khao sok
national park:w@8.94,98.53; Khao Lak=similan islands:b@8.64,98.25; Koh Chang:ib@12.07,102.32; Koh Lipe:ib@6.49,99.3; Sukhothai:h@17.01,99.82; Khao
Yai=khao yai national park:w@14.44,101.37; Phang Nga Bay=james bond island:iw@8.27,98.5; Koh Samet:ib@12.57,101.45; *Isan=udon thani,khon kaen:h`],
  ['VN', 'Vietnam', 'VND', 'hb', '', `Hanoi=ha noi,train street:ch@21.02,105.84; Ho Chi Minh City=saigon,cu chi:c@10.82,106.63; Ha Long Bay=halong,halong bay,lan ha bay,cat
ba:iw@20.91,107.18; Da Nang=danang,ba na hills,golden bridge:b@16.07,108.22; Hoi An:h@15.88,108.33; Sa Pa=sapa,fansipan:tm@22.34,103.84; Phu
Quoc:ib@10.23,103.97; Huế:h@16.46,107.6; Ninh Binh=tam coc,trang an:hw@20.25,105.97; Nha Trang:b@12.25,109.19; Da Lat=dalat:m@11.94,108.44; Phong
Nha=son doong,phong nha-ke bang:w@17.59,106.28; Mui Ne=phan thiet:bd@10.93,108.1; Cần Thơ=cai rang floating market:w@10.04,105.79; Con
Dao:ib@8.69,106.61; Cao Bằng=ban gioc:w@22.67,106.26; Mai Chau:m@20.66,105.08; Hai Phong:c@20.86,106.68; Quy Nhon:b@13.78,109.22; Buôn Ma
Thuôt:c@12.67,108.04; Vũng Tàu:b@10.35,107.08; *Mekong Delta:w; *Central Highlands=kon tum,pleiku:m`],
  ['KH', 'Cambodia', 'KHR', 'h', '', `Siem Reap=angkor wat,angkor:h@13.36,103.86; Phnom Penh:c@11.56,104.92; Koh Rong=koh rong samloem:ib@10.72,103.24; Kampot=kep:w@10.61,104.18;
Battambang:h@13.1,103.2; Sihanoukville:b@10.61,103.53; Mondulkiri=sen monorom:w@12.46,107.19`],
  ['LA', 'Laos', 'LAK', 'hw', '', `Luang Prabang=kuang si:hs@19.89,102.13; Vientiane:c@17.97,102.6; Vang Vieng:w@18.92,102.45; Si Phan Don=4000 islands,don det:i@13.97,105.92;
Pakse=bolaven plateau:w@15.12,105.8; Phonsavan=plain of jars:h@19.45,103.22; Nong Khiaw:m@20.57,102.61`],
  ['MM', 'Myanmar', 'MMK', 'hs', '', `Bagan:hs@21.17,94.86; Yangon=rangoon,shwedagon:cs@16.81,96.16; Mandalay=u bein bridge:h@21.97,96.08; Inle Lake=nyaung shwe:w@20.55,96.92;
Ngapali:b@18.42,94.33; Hpa-An:h@16.89,97.63`],
  ['MY', 'Malaysia', 'MYR', 'cw', '', `Kuala Lumpur=kl,petronas towers,batu caves:c@3.14,101.69; Langkawi:ib@6.35,99.8; Penang=george town,georgetown penang:ch@5.41,100.33; Cameron
Highlands:m@4.47,101.38; Malacca=melaka:h@2.2,102.24; Genting Highlands=genting:m@3.42,101.79; Kota Kinabalu=mount kinabalu,sabah:mt@5.97,116.07;
Perhentian Islands=perhentian:ib@5.9,102.75; Tioman Island=tioman:ib@2.79,104.17; Taman Negara:w@4.39,102.4; Kuching=sarawak,bako:cw@1.55,110.33;
Sipadan=semporna,mabul:iw@4.11,118.63; Redang Island=redang:ib@5.77,103.01; Ipoh:hc@4.58,101.08; Johor Bahru=legoland malaysia:c@1.47,103.76; Gunung
Mulu=mulu:w@4.05,114.81; Sandakan=sepilok,kinabatangan:w@5.84,118.12; Putrajaya:c@2.94,101.69; *Borneo=malaysian borneo:w`],
  ['SG', 'Singapore', 'SGD', 'c', '', `Sentosa=universal studios singapore:ib@1.25,103.83`],
  ['ID', 'Indonesia', 'IDR', 'iw', '', `Jakarta:c@-6.21,106.85; Ubud:hs@-8.51,115.26; Nusa Penida=nusa lembongan:ib@-8.73,115.54; Yogyakarta=jogja,borobudur,prambanan:h@-7.8,110.36;
Lombok=kuta lombok:ib@-8.65,116.32; Gili Islands=gili trawangan,gili air,gili:ib@-8.35,116.04; Komodo=komodo national park,labuan
bajo,flores:iw@-8.5,119.88; Raja Ampat:iw@-0.5,130.6; Mount Bromo=bromo:mt@-7.94,112.95; Ijen=kawah ijen,banyuwangi:mt@-8.06,114.24; Mount
Rinjani=rinjani:t@-8.41,116.46; Lake Toba=danau toba,samosir:w@2.61,98.84; Bandung:cm@-6.92,107.61; Sumba:ib@-9.65,119.9; Seminyak=kuta
bali,legian:b@-8.69,115.17; Uluwatu=padang padang,bingin:b@-8.83,115.09; Canggu:b@-8.65,115.14; Bukit Lawang=gunung leuser,orangutans:w@3.55,98.12;
Tana Toraja=toraja:h@-3.04,119.85; Derawan Islands=derawan:iw@2.28,118.24; Belitung:ib@-2.74,107.63; Surabaya:c@-7.25,112.75; Banda
Islands:i@-4.53,129.9; Wakatobi:iw@-5.32,123.58; Bunaken=manado:iw@1.62,124.76; Mount Batur=kintamani:mt@-8.24,115.38; Lovina=munduk:bw@-8.16,115.03;
Amed:b@-8.34,115.65; *Java:h; *Sumatra:w; *Sulawesi:w; *Kalimantan=indonesian borneo,tanjung puting:w`],
  ['PH', 'Philippines', 'PHP', 'ib', '', `Manila=intramuros:c@14.6,120.98; Boracay:ib@11.97,121.92; El Nido=bacuit bay:b@11.19,119.4; Palawan=puerto princesa,underground river:iw@9.74,118.74;
Coron:ib@12,120.2; Cebu=moalboal,oslob,kawasan falls:cb@10.32,123.89; Bohol=chocolate hills,panglao:iw@9.85,124.14; Siargao=cloud 9:ib@9.86,126.05;
Banaue=rice terraces,batad:tm@16.91,121.06; Baguio:m@16.42,120.59; Sagada:m@17.08,120.9; Vigan:h@17.57,120.39; Camiguin:i@9.17,124.72;
Davao:c@7.07,125.61; Tagaytay=taal volcano:m@14.1,120.93; Mount Pinatubo=pinatubo:t@15.14,120.35; Siquijor:i@9.21,123.52;
Batanes=basco:i@20.45,121.97; Mount Apo:t@6.99,125.27; *Visayas:ib; *Mindanao:w; *Luzon:m`],
  ['BN', 'Brunei', 'BND', 'w', '', ``],
  ['TL', 'Timor-Leste', 'USD', 'b', 'east timor', ``],
  ['AE', 'United Arab Emirates', 'AED', 'cd', 'uae', `Dubai=burj khalifa,palm jumeirah:c@25.08,55.31; Abu Dhabi=yas island,ferrari world:c@24.45,54.4; Sharjah:c@25.33,55.41; Ras Al Khaimah=jebel
jais:m@25.79,55.94; Al Ain:d@24.19,55.76; Fujairah:b@25.12,56.34; Hatta:m@24.8,56.12; Liwa Oasis=liwa,empty quarter:d@23.13,53.77`],
  ['SA', 'Saudi Arabia', 'SAR', 'sd', '', `Mecca=makkah,umrah,hajj:s@21.42,39.83; Medina=madinah,madina:s@24.47,39.61; Jeddah:cb@21.49,39.19; Riyadh=diriyah:c@24.69,46.72; AlUla=al
ula,hegra:hd@26.61,37.92; Abha=asir:m@18.22,42.51; Dammam=al khobar,khobar:c@26.43,50.1; Taif:m@21.27,40.42; Tabuk=neom:d@28.4,36.57`],
  ['OM', 'Oman', 'OMR', 'dm', '', `Muscat:c@23.58,58.41; Nizwá=jebel akhdar:h@22.93,57.53; Şalalah=dhofar:bw@17.02,54.09; Wahiba Sands=sharqiya sands:d@22.4,58.8; Jebel
Shams:tm@23.24,57.26; Musandam=khasab:bw@26.18,56.25; Wadi Shab=sur:w@22.84,59.24; Daymaniyat Islands:iw@23.85,58.08; Masirah Island:ib@20.43,58.79`],
  ['QA', 'Qatar', 'QAR', 'cd', '', `Doha=souq waqif:c@25.29,51.53`],
  ['BH', 'Bahrain', 'BHD', 'c', '', `Manama:c@26.23,50.59`],
  ['KW', 'Kuwait', 'KWD', 'c', '', ``],
  ['JO', 'Jordan', 'JOD', 'hd', '', `Petra=wadi musa:h@30.33,35.44; Wadi Rum:d@29.58,35.42; Amman:c@31.96,35.95; Dead Sea=dead sea jordan:w@31.71,35.58; Aqaba:b@29.53,35.01;
Jerash:h@32.27,35.89; Madaba=mount nebo:sh@31.72,35.79; Dana Biosphere Reserve=dana:tw@30.67,35.61`],
  ['IL', 'Israel', 'ILS', 'sh', '', `Jerusalem=western wall,holy sepulchre:s@31.77,35.22; Tel Aviv=jaffa:cb@32.08,34.78; Haifa=bahai gardens:c@32.81,35; Eilat:b@29.56,34.95;
Masada:hd@31.32,35.35; Nazareth:s@32.7,35.3; Sea of Galilee=tiberias:s@32.79,35.53; Acre=akko:h@32.93,35.08`],
  ['PS', 'Palestine', 'ILS', 'sh', '', `Bethlehem=church of the nativity:s@31.7,35.2; Jericho:h@31.87,35.45; Ramallah:c@31.9,35.2`],
  ['LB', 'Lebanon', 'LBP', 'h', '', `Beirut:c@33.89,35.5; Baalbek:h@34.01,36.22; Byblos=jbeil:h@34.12,35.65; Cedars of God=bsharri,qadisha:m@34.24,36.05;
Tripoli#tripoli-lebanon:h@34.44,35.84`],
  ['SY', 'Syria', 'SYP', 'h', '', `Damascus:h@33.51,36.29; Aleppo:h@36.2,37.16; Palmyra:h@34.55,38.27`],
  ['IQ', 'Iraq', 'IQD', 'sh', '', `Karbala:s@32.62,44.02; Najaf:s@32.03,44.35; Baghdad:h@33.34,44.4; Erbil=kurdistan:h@36.19,44.01; Babylon:h@32.54,44.42`],
  ['IR', 'Iran', 'IRR', 'h', '', `Isfahan=esfahan:h@32.65,51.67; Shiraz=persepolis:h@29.61,52.53; Tehran:c@35.69,51.42; Yazd:hd@31.9,54.37; Mashhad:s@36.3,59.61; Tabriz:h@38.08,46.29;
Kashan=abyaneh:h@33.98,51.44; Qeshm=hormuz island:i@26.85,55.9; Kish Island:ib@26.54,53.98; Qom:s@34.64,50.88`],
  ['YE', 'Yemen', 'YER', 'h', '', `Socotra:iw@12.51,53.92; Shibam:h@15.93,48.63`],
  ['TR', 'Türkiye', 'TRY', 'hb', 'turkey,turkiye', `Istanbul=hagia sophia,blue mosque,bosphorus:ch@41.01,28.95; Cappadocia=goreme,urgup,hot air balloons:hd@38.64,34.83; Antalya=kaleici:b@36.91,30.7;
Pamukkale=hierapolis,denizli:wh@37.92,29.12; Ephesus=selcuk,kusadasi:h@37.94,27.34; Bodrum:b@37.04,27.43; Fethiye=oludeniz,butterfly
valley:b@36.64,29.13; İzmir=cesme,alacati:c@38.41,27.14; Ankara:c@39.92,32.85; Konya=rumi,mevlana:s@37.87,32.48; Trabzon=uzungol,sumela:m@41.01,39.73;
Kaş=kalkan:b@36.2,29.64; Mount Nemrut=nemrut,adiyaman:h@37.98,38.74; Marmaris:b@36.85,28.27; Lycian Way:t@36.35,29.3; Bursa=uludag:hm@40.2,29.06;
Gaziantep:h@37.06,37.38; Mardin:h@37.31,40.74; Çanakkale=troy,gallipoli:h@40.16,26.41; Van=akdamar:hw@38.49,43.38; Alanya=side:b@36.54,32;
Kars=ani:h@40.6,43.09; Sanliurfa=gobekli tepe,urfa:h@37.17,38.79; *Black Sea Coast=rize,ayder:m; *Turkish Riviera=turquoise coast:b`],
  ['GE', 'Georgia', 'GEL', 'mh', '', `Tbilisi:ch@41.69,44.83; Kazbegi=stepantsminda,gergeti:mt@42.66,44.64; Batumi:b@41.64,41.63; Mestia=svaneti,ushguli:tm@43.05,42.73;
Sighnaghi=kakheti:h@41.62,45.92; Gudauri:m@42.48,44.48; Kutaisi:h@42.27,42.69; Mtskheta:h@41.85,44.72; Vardzia:h@41.38,43.28; Borjomi:w@41.85,43.4;
Tusheti=omalo:tm@42.37,45.63`],
  ['AM', 'Armenia', 'AMD', 'hm', '', `Yerevan:c@40.18,44.51; Lake Sevan=sevan:w@40.56,45.01; Dilijan:w@40.74,44.86; Tatev:hs@39.38,46.25; Garni=geghard:h@40.11,44.73; Gyumri:h@40.79,43.85`],
  ['AZ', 'Azerbaijan', 'AZN', 'ch', '', `Baku=flame towers,gobustan:c@40.38,49.89; Sheki=shaki:h@41.19,47.17; Gabala=qabala:m@40.98,47.85; Quba=khinalug:m@41.36,48.51`],
  ['KZ', 'Kazakhstan', 'KZT', 'mc', '', `Almaty=big almaty lake,shymbulak:cm@43.25,76.91; Astana=nur-sultan:c@51.17,71.43; Charyn Canyon=charyn:wd@43.35,79.08; Kolsai
Lakes=kaindy,kolsay:mt@42.99,78.33; Turkistan:hs@43.3,68.24; Shymkent:c@42.31,69.6; Mangystau=aktau,bozzhyra:d@43.66,51.17`],
  ['KG', 'Kyrgyzstan', 'KGS', 'mt', '', `Bishkek=ala archa:c@42.87,74.59; Issyk-Kul=cholpon-ata:w@42.45,77.25; Song-Kul:mt@41.83,75.13; Karakol=ala-kul:tm@42.49,78.39; Osh:h@40.53,72.8;
Arslanbob:w@41.34,72.93`],
  ['UZ', 'Uzbekistan', 'UZS', 'h', '', `Samarkand=registan:h@39.65,66.96; Bukhara:h@39.77,64.43; Khiva:h@41.38,60.36; Tashkent:c@41.26,69.22; Nukus=aral sea,moynaq:d@42.46,59.61; Fergana
Valley=fergana:h@40.38,71.78`],
  ['TJ', 'Tajikistan', 'TJS', 'm', '', `Pamir Highway=pamir,khorog,murghab:rm@38.17,73.97; Dushanbe:c@38.54,68.78; Iskanderkul=fann mountains:tm@39.07,68.37; Seven Lakes=marguzor:t@39.2,67.8`],
  ['TM', 'Turkmenistan', 'TMT', 'd', '', `Darvaza Gas Crater=door to hell,darvaza:d@40.25,58.44; Ashgabat:c@37.95,58.38; Merv=mary:h@37.66,62.19`],
  ['RU', 'Russia', 'RUB', 'ch', '', `Moscow=red square,kremlin:c@55.75,37.62; Saint Petersburg=st petersburg,hermitage:ch@59.94,30.31; Lake Baikal=baikal,irkutsk,olkhon:w@53.16,107.38;
Kamchatka=petropavlovsk:mw@53.05,158.65; Kazan:h@55.79,49.12; Sochi=krasnaya polyana:bm@43.6,39.72; Murmansk=teriberka:w@68.97,33.1; Mount
Elbrus=elbrus:mt@43.35,42.44; Vladivostok:c@43.11,131.87; Golden Ring=suzdal,vladimir:h@56.42,40.45; Kaliningrad:h@54.71,20.51; Altai
Mountains=altai,gorno-altaysk:mt@50.8,86.5; Lake Ladoga=karelia,ruskeala:w@61.95,30.58; Derbent=dagestan:hm@42.07,48.29; *Siberia=trans-siberian
railway,trans-siberian:r; *Chechnya=grozny,north caucasus:m`],
  ['FR', 'France', 'EUR', 'ch', '', `Paris=eiffel tower,louvre,disneyland paris,montmartre:ch@48.85,2.35; Nice=french riviera,cote d'azur:b@43.7,7.27; Mont Saint-Michel=mont st
michel:hs@48.64,-1.51; Chamonix=mont blanc:tm@45.92,6.87; Lyon:c@45.75,4.85; Marseille=calanques:cb@43.3,5.38; Bordeaux:c@44.84,-0.58;
Provence=aix-en-provence,lavender fields,valensole,gordes:w@43.95,5.4; Strasbourg:h@48.58,7.75; Colmar=alsace:h@48.08,7.36; Versailles:h@48.8,2.13;
Annecy:w@45.91,6.13; Cannes:b@43.55,7.01; Saint-Tropez=st tropez:b@43.27,6.64; Corsica=ajaccio,bonifacio:ib@41.92,8.74; Loire
Valley=chambord,amboise,chenonceau:h@47.41,0.98; Normandy=etretat,omaha beach,bayeux:h@49.28,-0.7; Avignon:h@43.95,4.81; Lourdes:s@43.09,-0.05;
Toulouse:c@43.6,1.44; Carcassonne:h@43.21,2.35; Biarritz:b@43.48,-1.56; Brittany=saint-malo,st malo:b@48.65,-2.03; Verdon Gorge=gorges du
verdon:w@43.75,6.33; Tour du Mont Blanc=tmb:t@45.83,6.86; Honfleur=deauville:h@49.42,0.23; Montpellier:c@43.61,3.88; Nantes:c@47.22,-1.55;
Lille:c@50.63,3.06; Dijon=burgundy,beaune:h@47.31,5.01; Reims=champagne:h@49.27,4.03; Giverny:h@49.08,1.53; Megève=courchevel,val
thorens,meribel:m@45.86,6.62; *French Alps:m; *Dordogne=lascaux:h; *Occitanie=pyrenees:m`],
  ['GB', 'United Kingdom', 'GBP', 'ch', 'uk,britain,great britain', `London=big ben,tower bridge:ch@51.51,-0.13; Edinburgh=arthurs seat:h@55.95,-3.2; Scottish Highlands=highlands,glencoe,ben nevis,fort
william:mr@56.82,-5.11; Isle of Skye=skye:im@57.41,-6.19; Lake District=windermere,scafell pike:mt@54.38,-2.91; Bath:h@51.38,-2.36;
Oxford:h@51.75,-1.26; Cambridge:h@52.2,0.12; Stonehenge=salisbury:h@51.18,-1.83; Cotswolds=bibury,bourton-on-the-water:h@51.88,-1.75; Cornwall=st
ives,lands end,newquay:b@50.21,-5.48; Liverpool:c@53.41,-2.98; Manchester:c@53.48,-2.24; York:h@53.96,-1.08; Snowdonia=eryri,snowdon:tm@53.07,-4.08;
Brighton=seven sisters:b@50.83,-0.14; Loch Ness=inverness:w@57.32,-4.42; Glasgow:c@55.87,-4.26; Belfast=titanic belfast:c@54.6,-5.93; Giant's
Causeway=giants causeway:w@55.24,-6.51; Cardiff:c@51.48,-3.18; Peak District=bakewell:tm@53.35,-1.83; Bristol:c@51.46,-2.6; Birmingham:c@52.48,-1.9;
Jurassic Coast=durdle door,dorset:b@50.62,-2.28; North Coast 500=nc500:r@58.55,-4.75; Yorkshire Dales:w@54.23,-2.16;
Stratford-upon-Avon=shakespeare:h@52.19,-1.71; Whitby:b@54.49,-0.61; Orkney=orkney islands:ih@58.98,-2.96; Shetland:iw@60.15,-1.15; Isle of
Wight:i@50.7,-1.3; Warner Bros Studio Tour London=harry potter studios:c@51.69,-0.42; Canterbury=dover:h@51.28,1.08; *Scotland:mr; *England:h;
*Wales:m; *Northern Ireland:w`],
  ['IE', 'Ireland', 'EUR', 'wr', '', `Dublin=guinness:c@53.33,-6.25; Cliffs of Moher:w@52.97,-9.43; Galway=connemara:c@53.27,-9.05; Ring of Kerry=killarney:r@52.06,-9.51;
Cork=blarney:c@51.9,-8.47; Dingle:br@52.14,-10.27; Aran Islands:i@53.12,-9.73`],
  ['ES', 'Spain', 'EUR', 'cb', '', `Barcelona=sagrada familia:cb@41.39,2.16; Madrid=prado:c@40.42,-3.7; Seville=sevilla:h@37.38,-5.97; Granada=alhambra:h@37.19,-3.61;
Valencia:cb@39.47,-0.38; Ibiza:ib@38.98,1.42; Mallorca=majorca,palma:ib@39.61,2.92; Tenerife=mount teide,teide:im@28.29,-16.62; Málaga=costa del
sol:b@36.72,-4.42; Córdoba=mezquita:h@37.88,-4.78; Toledo:h@39.86,-4.02; San Sebastian=donostia:b@43.32,-1.98; Bilbao=guggenheim:c@43.26,-2.93; Camino
de Santiago=santiago de compostela,camino:ts@42.88,-8.54; Gran Canaria=maspalomas:ib@27.92,-15.55; Lanzarote:i@29.04,-13.63;
Fuerteventura:ib@28.36,-14.05; Ronda:h@36.74,-5.17; Segovia:h@40.95,-4.12; Menorca:ib@39.95,4.11; Marbella:b@36.52,-4.89; Cadiz=tarifa:b@36.53,-6.29;
Costa Brava=cadaques,girona:b@41.98,2.82; Picos de Europa:tm@43.19,-4.83; Pamplona=san fermin,running of the bulls:c@42.82,-1.64; Buñol=la
tomatina:c@39.42,-0.78; Montserrat#montserrat-spain=montserrat monastery:ms@41.59,1.84; Salamanca:h@40.97,-5.66; Zaragoza:c@41.66,-0.88;
Formentera:ib@38.7,1.45; La Palma:it@28.66,-17.87; *Andalusia=andalucia:h; *Canary Islands:ib; *Catalonia=catalunya:cb; *Basque Country=pais vasco:c;
*Balearic Islands:ib; *Galicia:bs`],
  ['PT', 'Portugal', 'EUR', 'b', '', `Lisbon=lisboa,belem:c@38.73,-9.15; Porto=oporto,douro valley:c@41.15,-8.61; Algarve=lagos portugal,albufeira,benagil:b@37.09,-8.25; Sintra=pena
palace,cabo da roca:h@38.8,-9.38; Madeira=funchal:im@32.75,-17; Azores=sao miguel,ponta delgada:iw@37.78,-25.5; Fátima:s@39.62,-8.65;
Nazaré:b@39.6,-9.07; Coimbra:h@40.21,-8.42; Évora:h@38.57,-7.9; Peneda-Geres=geres:tw@41.73,-8.16; Óbidos:h@39.36,-9.16`],
  ['IT', 'Italy', 'EUR', 'hc', '', `Rome=roma,colosseum,vatican tour:h@41.89,12.51; Venice=venezia,burano,murano:h@45.44,12.33; Florence=firenze,duomo:h@43.78,11.25;
Milan=milano:c@45.46,9.19; Amalfi Coast=amalfi,positano,ravello:b@40.63,14.6; Cinque Terre=vernazza,manarola,riomaggiore:hb@44.13,9.71; Pisa=leaning
tower:h@43.71,10.4; Naples=napoli:c@40.85,14.27; Pompeii=vesuvius,mount vesuvius,herculaneum:h@40.75,14.49; Tuscany=siena,val d'orcia,san
gimignano,chianti:r@43.32,11.33; Dolomites=tre cime,cortina,val gardena,alta via 1:tm@46.54,12.13; Lake Como=como,bellagio:w@45.99,9.26;
Sicily=palermo,taormina,mount etna,etna,catania:ih@37.6,14.02; Sardinia=cagliari,costa smeralda:ib@40.12,9.01; Capri:i@40.55,14.24;
Verona:h@45.44,10.99; Bologna:c@44.49,11.34; Turin=torino:c@45.07,7.69; Lake Garda=garda,sirmione:w@45.61,10.64; Puglia=alberobello,polignano a
mare,bari,lecce:hb@40.78,17.24; Matera:h@40.67,16.6; Assisi=umbria:s@43.07,12.62; Sorrento:b@40.63,14.38; Genoa=portofino:c@44.4,8.94;
Ischia:i@40.74,13.95; Perugia:h@43.11,12.39; Rimini:b@44.06,12.57; Ravenna:h@44.41,12.2; Padua=padova:h@45.41,11.88; Trieste:c@45.65,13.78; Aosta
Valley=courmayeur,matterhorn italy:m@45.74,7.32; Braies Lake=lago di braies:w@46.69,12.08; Elba:ib@42.78,10.2; Lucca:h@43.84,10.5; *Italian Alps:m;
*Calabria=tropea:b`],
  ['VA', 'Vatican City', 'EUR', 'sh', 'vatican,st peters basilica', ``],
  ['CH', 'Switzerland', 'CHF', 'mw', '', `Interlaken=harder kulm:m@46.68,7.87; Zermatt=matterhorn,gornergrat:mt@46.02,7.75; Lucerne=luzern,mount pilatus,rigi:c@47.05,8.31; Zürich:c@47.37,8.55;
Jungfraujoch=jungfrau,top of europe:m@46.55,7.98; Grindelwald=first,bachalpsee:mt@46.62,8.04; Lauterbrunnen=murren,wengen:mw@46.59,7.91;
Geneva:c@46.2,6.15; Bern:h@46.95,7.45; Mount Titlis=titlis,engelberg:m@46.77,8.43; St. Moritz=bernina express:m@46.5,9.84; Montreux=chateau de
chillon,vevey:c@46.43,6.91; Lugano=ticino:w@46.01,8.96; Basel:c@47.56,7.57; Lausanne:c@46.52,6.63; Davos:m@46.8,9.84; Rhine
Falls=schaffhausen:w@47.68,8.62; Oeschinensee=kandersteg:mt@46.5,7.73; Gstaad:m@46.47,7.29; Gruyeres:h@46.58,7.08; Glacier Express:r@46.63,8.59;
*Swiss Alps=bernese oberland:mt`],
  ['AT', 'Austria', 'EUR', 'mh', '', `Vienna=wien,schonbrunn:hc@48.21,16.37; Salzburg=sound of music:h@47.8,13.04; Hallstatt:hm@47.56,13.65; Innsbruck=tyrol:m@47.26,11.39; Zell am
See=kaprun,grossglockner:m@47.32,12.8; Graz:c@47.07,15.44; Wachau Valley=wachau,melk:h@48.36,15.45; Kitzbühel:m@47.45,12.39; St. Anton am Arlberg=st
anton:m@47.13,10.27; Mayrhofen=zillertal:m@47.17,11.87; Bad Gastein:m@47.12,13.13; *Tyrol=tirol:m; *Salzkammergut=wolfgangsee,gosausee:w`],
  ['DE', 'Germany', 'EUR', 'ch', '', `Berlin=brandenburg gate:c@52.52,13.41; Munich=munchen,oktoberfest:c@48.14,11.58; Neuschwanstein Castle=neuschwanstein,fussen:h@47.56,10.75;
Hamburg:c@53.55,9.99; Frankfurt:c@50.11,8.68; Cologne=koln:c@50.93,6.95; Black Forest=schwarzwald,titisee,triberg:w@48.13,8.23;
Heidelberg:h@49.41,8.69; Dresden=saxon switzerland,bastei:h@51.05,13.74; Rothenburg ob der Tauber=romantic road,rothenburg:h@49.38,10.19;
Berchtesgaden=konigssee,eagles nest:m@47.63,13; Zugspitze=garmisch,garmisch-partenkirchen,eibsee:m@47.42,10.99; Nuremberg:h@49.45,11.08; Rhine
Valley=bacharach,burg eltz,koblenz:h@50.15,7.71; Leipzig:c@51.34,12.37; Stuttgart:c@48.78,9.18; Düsseldorf:c@51.22,6.78; Bremen:h@53.08,8.81;
Lübeck:h@53.87,10.69; Rugen=sellin:b@54.44,13.43; Bamberg:h@49.9,10.9; Freiburg:c@48,7.85; Hanover:c@52.37,9.73; Potsdam=sanssouci:h@52.4,13.07;
Europa-Park=rust:c@48.27,7.72; *Bavaria=bayern,bavarian alps:hm; *Moselle Valley=moselle,cochem:h; *Harz=quedlinburg,brocken:m`],
  ['NL', 'Netherlands', 'EUR', 'ch', 'holland', `Amsterdam=van gogh museum,anne frank:c@52.37,4.89; Keukenhof=tulip fields,lisse:w@52.27,4.55; Rotterdam=kinderdijk:c@51.92,4.48;
Giethoorn:h@52.74,6.08; The Hague=den haag,scheveningen:c@52.08,4.3; Utrecht:c@52.09,5.12; Zaanse Schans:h@52.47,4.82; Maastricht:h@50.85,5.69;
Texel:ib@53.08,4.8; Delft:h@52.01,4.36`],
  ['BE', 'Belgium', 'EUR', 'hc', '', `Brussels=bruxelles,atomium:c@50.85,4.35; Bruges=brugge:h@51.21,3.22; Ghent=gent:h@51.05,3.72; Antwerp:c@51.22,4.4; Dinant=ardennes:h@50.26,4.91;
Leuven:h@50.88,4.7`],
  ['LU', 'Luxembourg', 'EUR', 'hc', '', `Vianden:h@49.93,6.21; Mullerthal=echternach:t@49.79,6.31`],
  ['LI', 'Liechtenstein', 'CHF', 'mh', '', ``],
  ['MC', 'Monaco', 'EUR', 'cb', 'monte carlo', ``],
  ['AD', 'Andorra', 'EUR', 'm', '', ``],
  ['SM', 'San Marino', 'EUR', 'h', '', ``],
  ['MT', 'Malta', 'EUR', 'hi', '', `Valletta:h@35.9,14.51; Gozo=blue lagoon malta,comino:ib@36.04,14.24; Mdina:h@35.89,14.4; Sliema=st julians:cb@35.91,14.5`],
  ['GR', 'Greece', 'EUR', 'hi', '', `Santorini=oia,fira,thira:ih@36.41,25.43; Athens=acropolis,parthenon:h@37.98,23.73; Mykonos:ib@37.45,25.33; Crete=heraklion,chania,elafonissi,samaria
gorge:ib@35.24,24.81; Rhodes=lindos:ih@36.43,28.22; Corfu:ib@39.62,19.92; Meteora=kalabaka:sm@39.72,21.63; Zakynthos=navagio,zante:ib@37.79,20.9;
Thessaloníki:c@40.64,22.93; Milos:ib@36.72,24.43; Náxos:ib@37.1,25.38; Páros=antiparos:ib@37.08,25.15; Delphi:h@38.48,22.5; Mount
Olympus=olympus:tm@40.08,22.36; Kefalonia=cephalonia:ib@38.18,20.49; Hydra:i@37.35,23.47; Náfplio=mycenae,epidaurus:h@37.57,22.81; Kos:ib@36.89,27.29;
Olympia:h@37.64,21.63; Ios:ib@36.72,25.28; Skiáthos=skopelos:ib@39.16,23.49; Lefkáda:ib@38.71,20.64; Mount Athos=athos:s@40.16,24.33; *Greek
Islands=cyclades:ib; *Peloponnese:h`],
  ['CY', 'Cyprus', 'EUR', 'bh', '', `Paphos=aphrodites rock:hb@34.78,32.42; Limassol:cb@34.68,33.04; Ayia Napa=cape greco,protaras:b@35.01,34.06; Larnaca:b@34.92,33.63; Troodos=troodos
mountains:m@34.92,32.88; Nicosia:c@35.17,33.35; Kyrenia=girne:hb@35.34,33.32`],
  ['HR', 'Croatia', 'EUR', 'bh', '', `Dubrovnik=kings landing:h@42.64,18.11; Split=diocletian palace:hb@43.51,16.44; Plitvice Lakes=plitvice:w@44.88,15.62; Hvar:ib@43.17,16.44;
Zagreb:c@45.81,15.98; Zadar:hb@44.12,15.23; Istria=rovinj,pula:hb@45.08,13.64; Krka National Park=krka,sibenik:w@43.8,15.97; Korčula:i@42.96,17.14;
Brac=bol,zlatni rat:ib@43.26,16.65; Makarska:b@43.3,17.02; Vis:i@43.05,16.18`],
  ['SI', 'Slovenia', 'EUR', 'mw', '', `Lake Bled=bled:w@46.36,14.09; Ljubljana:c@46.05,14.51; Triglav National Park=triglav,bohinj,soca valley,bovec:tm@46.33,13.77; Postojna
Cave=postojna,predjama castle:w@45.78,14.2; Piran:b@45.53,13.57; Logar Valley:m@46.41,14.63`],
  ['BA', 'Bosnia and Herzegovina', 'BAM', 'h', 'bosnia', `Mostar=blagaj:h@43.34,17.81; Sarajevo:h@43.85,18.36; Jajce:h@44.34,17.27; Medjugorje:s@43.19,17.68`],
  ['ME', 'Montenegro', 'EUR', 'mb', '', `Kotor=bay of kotor,perast:h@42.42,18.77; Budva=sveti stefan:b@42.29,18.84; Durmitor=zabljak:tm@43.15,19.12; Lake Skadar:w@42.2,19.3;
Ulcinj:b@41.93,19.22`],
  ['AL', 'Albania', 'ALL', 'bm', '', `Tirana:c@41.33,19.82; Ksamil=saranda,albanian riviera:b@39.77,20; Theth=valbona,albanian alps:tm@42.4,19.77; Berat:h@40.71,19.95;
Gjirokastër:h@40.08,20.14; Shkodër:h@42.07,19.51; Himarë=dhermi:b@40.1,19.74`],
  ['MK', 'North Macedonia', 'MKD', 'hw', 'macedonia', `Ohrid=lake ohrid:hw@41.12,20.8; Skopje=matka canyon:c@42,21.43`],
  ['RS', 'Serbia', 'RSD', 'c', '', `Belgrade:c@44.8,20.47; Novi Sad=exit festival:c@45.25,19.84; Tara National Park=drina house:w@43.89,19.55; Zlatibor:m@43.73,19.7`],
  ['XK', 'Kosovo', 'EUR', 'h', '', `Prizren:h@42.21,20.74; Pristina:c@42.66,21.17; Peja=rugova:mt@42.66,20.29`],
  ['RO', 'Romania', 'RON', 'mh', '', `Bucharest:c@44.43,26.11; Braşov=transylvania:h@45.65,25.61; Bran Castle=dracula castle,bran:h@45.52,25.37; Sibiu=transfagarasan:hr@45.8,24.15;
Cluj-Napoca:c@46.77,23.6; Sighișoara:h@46.22,24.79; Sinaia=peles castle:hm@45.35,25.55; Danube Delta=tulcea:w@45.17,29.4; Maramures:h@47.7,24.1;
Timişoara:c@45.75,21.23`],
  ['BG', 'Bulgaria', 'BGN', 'mh', '', `Sofia:c@42.7,23.32; Plovdiv:h@42.15,24.75; Rila Monastery=rila,seven rila lakes:sm@42.13,23.34; Bansko=pirin:m@41.84,23.49; Veliko
Tarnovo:h@43.08,25.63; Varna:b@43.22,27.91; Sunny Beach=nessebar:b@42.69,27.71`],
  ['HU', 'Hungary', 'HUF', 'c', '', `Budapest=szechenyi baths:c@47.5,19.04; Lake Balaton=balaton,siofok,tihany:w@46.83,17.73; Eger:h@47.9,20.37; Szentendre:h@47.67,19.08;
Debrecen=hortobagy:c@47.53,21.62; Pécs:h@46.08,18.23`],
  ['CZ', 'Czechia', 'CZK', 'h', 'czech republic', `Prague=praha,charles bridge:h@50.09,14.42; Český Krumlov:h@48.81,14.32; Karlovy Vary=karlsbad:h@50.23,12.87; Kutná Hora:h@49.95,15.27;
Brno:c@49.2,16.61; Bohemian Switzerland=pravcicka brana:tw@50.88,14.28; Olomouc:h@49.6,17.25; Pilsen=plzen:c@49.75,13.38`],
  ['SK', 'Slovakia', 'EUR', 'mh', '', `Bratislava:c@48.15,17.11; High Tatras=strbske pleso,tatras,poprad:tm@49.17,20.13; Košice:h@48.71,21.26; Spis Castle:h@49,20.77; Banská
Štiavnica:h@48.45,18.91; Slovak Paradise:t@48.93,20.38`],
  ['PL', 'Poland', 'PLN', 'h', '', `Kraków=cracow,wieliczka:h@50.06,19.94; Warsaw:c@52.23,21.01; Zakopane=morskie oko:tm@49.3,19.95; Gdańsk=sopot:h@54.35,18.65;
Auschwitz-Birkenau=auschwitz,oswiecim:h@50.03,19.18; Wroclaw:h@51.1,17.03; Poznań:c@52.41,16.93; Toruń:h@53.01,18.6; Bialowieza
Forest=bialowieza:w@52.7,23.85; Malbork Castle:h@54.04,19.03; Lodz:c@51.77,19.47; Częstochowa=jasna gora:s@50.8,19.12; Lublin=zamosc:h@51.25,22.57`],
  ['UA', 'Ukraine', 'UAH', 'h', '', `Kyiv=kiev:h@50.45,30.52; Lviv:h@49.84,24.02; Odesa=odessa:b@46.48,30.73; Carpathians#carpathians-ukraine=yaremche,hoverla,bukovel:tm@48.36,24.4;
Chernivtsi:h@48.29,25.93`],
  ['BY', 'Belarus', 'BYN', 'h', '', `Minsk:c@53.9,27.57; Mir Castle=nesvizh:h@53.45,26.47; Brest#brest-belarus:h@52.1,23.69`],
  ['MD', 'Moldova', 'MDL', 'h', '', `Chisinau:c@47.01,28.86; Orheiul Vechi:h@47.3,28.97`],
  ['LT', 'Lithuania', 'EUR', 'h', '', `Vilnius=trakai:h@54.69,25.28; Curonian Spit=nida,klaipeda:b@55.31,21.01; Kaunas:h@54.9,23.91; Hill of Crosses=siauliai:s@56.02,23.42`],
  ['LV', 'Latvia', 'EUR', 'h', '', `Riga:h@56.95,24.11; Jūrmala:b@56.97,23.77; Sigulda=gauja:w@57.15,24.86; Cēsis:h@57.31,25.27; Rundale Palace:h@56.41,24.02`],
  ['EE', 'Estonia', 'EUR', 'h', '', `Tallinn:h@59.44,24.75; Tartu:c@58.38,26.73; Saaremaa=kuressaare:i@58.41,22.5; Lahemaa National Park:w@59.57,25.8; Pärnu:b@58.39,24.5`],
  ['FI', 'Finland', 'EUR', 'w', '', `Helsinki=suomenlinna:c@60.17,24.94; Rovaniemi=santa claus village:w@66.5,25.69; Levi=kittila:mw@67.8,24.81; Turku=archipelago:h@60.45,22.27;
Tampere:c@61.5,23.79; Inari=saariselka,ivalo:w@68.91,27.03; Lake Saimaa=savonlinna:w@61.87,28.88; Porvoo:h@60.39,25.67; Kilpisjarvi=saana,lake
kilpis:wt@69.05,20.79; *Finnish Lapland=lapland:w`],
  ['SE', 'Sweden', 'SEK', 'cw', '', `Stockholm=gamla stan:c@59.33,18.07; Gothenburg:c@57.71,11.97; Kiruna=icehotel:w@67.86,20.23; Abisko=kungsleden:tw@68.35,18.83; Malmö:c@55.61,13;
Gotland=visby:ih@57.64,18.3; Uppsala:h@59.86,17.64; Are:m@63.4,13.08; Lund:h@55.71,13.19; *Swedish Lapland:w`],
  ['NO', 'Norway', 'NOK', 'mw', '', `Oslo:c@59.91,10.75; Bergen=bryggen:hc@60.39,5.32; Tromso=northern lights,aurora:w@69.65,18.96; Lofoten Islands=lofoten,reine,svolvaer:im@68.23,14.56;
Geirangerfjord=geiranger:w@62.1,7.21; Preikestolen=pulpit rock,stavanger:t@58.99,6.19; Trolltunga=odda:t@60.12,6.74;
Flam=aurland,naeroyfjord:mr@60.86,7.12; Ålesund:c@62.47,6.15; Svalbard=longyearbyen,spitsbergen:w@78.22,15.65; Trondheim:h@63.43,10.4; Nordkapp=north
cape:rw@71.17,25.78; Jotunheimen=besseggen:t@61.64,8.31; Senja:im@69.3,17.03; Atlantic Ocean Road:r@63.02,7.35; Kjeragbolten=kjerag:t@59.03,6.59;
*Norwegian Fjords=norway in a nutshell:wr; *Finnmark=alta,norwegian lapland:w`],
  ['DK', 'Denmark', 'DKK', 'ch', '', `Copenhagen=tivoli,nyhavn:c@55.68,12.57; Aarhus:c@56.16,10.2; Legoland Billund=billund,legoland:c@55.74,9.13; Odense:h@55.4,10.39;
Skagen:b@57.72,10.58; Bornholm:i@55.13,14.92; Moens Klint:w@54.96,12.55; Helsingor=kronborg:h@56.04,12.61`],
  ['FO', 'Faroe Islands', 'DKK', 'iw', '', ``],
  ['GL', 'Greenland', 'DKK', 'w', '', `Ilulissat=disko bay,ilulissat icefjord:w@69.22,-51.1; Nuuk:c@64.18,-51.72`],
  ['IS', 'Iceland', 'ISK', 'wr', '', `Reykjavík=blue lagoon iceland:c@64.15,-21.94; Golden Circle=gullfoss,geysir,thingvellir:wr@64.31,-20.3; Vik=black sand
beach,reynisfjara:b@63.42,-19.01; Jokulsarlon=diamond beach,vatnajokull:w@64.05,-16.18; Akureyri=myvatn,husavik:w@65.68,-18.09;
Snaefellsnes=kirkjufell:r@64.92,-23.31; Landmannalaugar=laugavegur:t@63.99,-19.06; Ring Road#ring-road-iceland:r@64.96,-19.02;
Westfjords=dynjandi,isafjordur:rw@66.07,-23.13; Seydisfjordur=egilsstadir:w@65.26,-14.01`],
  ['EG', 'Egypt', 'EGP', 'hd', '', `Cairo=giza,pyramids,pyramids of giza,sphinx:h@30.06,31.25; Luxor=valley of the kings,karnak:h@25.7,32.64; Aswan=abu simbel,philae:h@24.09,32.9;
Alexandria:h@31.2,29.92; Hurghada=el gouna:b@27.26,33.81; Sharm El Sheikh=ras mohammed:b@27.92,34.33; Dahab=blue hole:b@28.48,34.5; Siwa
Oasis=siwa:d@29.2,25.52; Mount Sinai=saint catherine,st catherine:ts@28.54,33.97; White Desert=bahariya:d@27.29,28.2; Marsa Alam:b@25.06,34.89`],
  ['MA', 'Morocco', 'MAD', 'hd', '', `Marrakech=marrakesh,jemaa el-fnaa:h@31.63,-8; Fes=fez:h@34.03,-5; Chefchaouen=blue city morocco:h@35.17,-5.27; Casablanca:c@33.59,-7.61; Merzouga=erg
chebbi,sahara morocco:d@31.1,-4.01; Essaouira:b@31.51,-9.77; Atlas Mountains=toubkal,imlil:tm@31.14,-7.92; Ouarzazate=ait benhaddou:hd@30.92,-6.9;
Tangier=tanger:c@35.77,-5.8; Agadir=taghazout:b@30.42,-9.6; Rabat:c@34.01,-6.83; Meknes=volubilis:h@33.89,-5.55; Todra Gorge=dades
valley,tinghir:m@31.59,-5.59`],
  ['TN', 'Tunisia', 'TND', 'hb', '', `Tunis=sidi bou said,carthage:h@36.82,10.17; Djerba:ib@33.81,10.86; Hammamet:b@36.4,10.62; Sousse:b@35.83,10.64; Tozeur=star wars
tunisia,douz:d@33.92,8.13; Kairouan:h@35.68,10.1; El Jem:h@35.3,10.71`],
  ['DZ', 'Algeria', 'DZD', 'hd', '', `Algiers:c@36.73,3.09; Tassili n'Ajjer=djanet:d@24.55,9.48; Oran:c@35.7,-0.64; Constantine:h@36.37,6.61; Timgad:h@35.48,6.47; Ghardaïa:h@32.49,3.67`],
  ['LY', 'Libya', 'LYD', 'h', '', `Tripoli:hc@32.89,13.19; Leptis Magna:h@32.64,14.29`],
  ['SD', 'Sudan', 'SDG', 'h', '', `Meroe=pyramids of meroe:h@16.94,33.75`],
  ['SS', 'South Sudan', 'SSP', 'w', '', ``],
  ['ET', 'Ethiopia', 'ETB', 'hm', '', `Lalibela:hs@12.03,39.05; Addis Ababa:c@9.02,38.75; Simien Mountains=gondar,simien:tm@13.18,38.07; Danakil Depression=danakil,erta ale:d@14.24,40.3;
Axum=aksum:h@14.12,38.72; Omo Valley=jinka:w@5.79,36.56; Bahir Dar=lake tana:w@11.59,37.39; Harar:h@9.31,42.12`],
  ['ER', 'Eritrea', 'ERN', 'h', '', ``],
  ['DJ', 'Djibouti', 'DJF', 'dw', '', `Lake Assal:d@11.66,42.41`],
  ['SO', 'Somalia', 'SOS', 'b', '', ``],
  ['KE', 'Kenya', 'KES', 'w', '', `Maasai Mara=masai mara,great migration:w@-1.49,35.14; Nairobi:cw@-1.28,36.82; Amboseli=amboseli national park:w@-2.65,37.26; Diani
Beach=diani,ukunda:b@-4.28,39.59; Mombasa:b@-4.05,39.66; Lake Nakuru=nakuru:w@-0.37,36.09; Mount Kenya:tm@-0.15,37.31; Lamu:ih@-2.27,40.9; Lake
Naivasha=naivasha,hells gate:w@-0.77,36.35; Tsavo=tsavo east:w@-2.98,38.47; Samburu:w@0.6,37.53; Watamu=malindi:b@-3.35,40.02`],
  ['TZ', 'Tanzania', 'TZS', 'wt', '', `Mount Kilimanjaro=kilimanjaro,moshi:t@-3.07,37.35; Serengeti=serengeti national park:w@-2.33,34.83; Zanzibar=stone town,nungwi:ib@-6.16,39.2;
Ngorongoro Crater=ngorongoro:w@-3.17,35.59; Arusha=mount meru:c@-3.37,36.68; Dar es Salaam:c@-6.82,39.27; Tarangire:w@-4.05,36; Pemba
Island=pemba:i@-5.13,39.79; Mafia Island:iw@-7.85,39.78; Lake Manyara:w@-3.55,35.82; Ruaha:w@-7.5,34.9`],
  ['UG', 'Uganda', 'UGX', 'w', '', `Bwindi=bwindi impenetrable forest,gorilla trekking:tw@-1.03,29.68; Kampala:c@0.32,32.58; Murchison Falls:w@2.28,31.68; Jinja=source of the
nile:w@0.44,33.2; Queen Elizabeth National Park:w@-0.2,30; Rwenzori Mountains=rwenzori:t@0.39,29.92; Lake Bunyonyi:w@-1.29,29.92; Kibale=fort
portal:w@0.8,31.07`],
  ['RW', 'Rwanda', 'RWF', 'w', '', `Volcanoes National Park=musanze,gorillas rwanda:tw@-1.48,29.53; Kigali:c@-1.95,30.06; Lake Kivu=gisenyi:w@-1.7,29.26; Nyungwe Forest:w@-2.48,29.2;
Akagera:w@-1.88,30.7`],
  ['BI', 'Burundi', 'BIF', 'w', '', `Bujumbura:c@-3.38,29.36`],
  ['CD', 'DR Congo', 'CDF', 'w', 'democratic republic of the congo', `Virunga National Park=virunga,nyiragongo,goma:tw@-1.52,29.25; Kinshasa:c@-4.33,15.31`],
  ['CG', 'Republic of the Congo', 'XAF', 'w', '', ``],
  ['CF', 'Central African Republic', 'XAF', 'w', '', ``],
  ['CM', 'Cameroon', 'XAF', 'wm', '', `Mount Cameroon=buea,limbe:tm@4.22,9.17; Douala:c@4.05,9.7; Kribi:b@2.94,9.91`],
  ['GA', 'Gabon', 'XAF', 'w', '', `Loango National Park=loango:w@-2.2,9.6`],
  ['GQ', 'Equatorial Guinea', 'XAF', 'w', '', ``],
  ['ST', 'São Tomé and Príncipe', 'STN', 'ib', 'sao tome', ``],
  ['NG', 'Nigeria', 'NGN', 'c', '', `Lagos#lagos-nigeria:c@6.45,3.39; Abuja=zuma rock:c@9.06,7.5; Calabar=obudu:c@4.96,8.33; Kano:h@12,8.52`],
  ['GH', 'Ghana', 'GHS', 'hb', '', `Accra:c@5.56,-0.2; Cape Coast=elmina,kakum:hb@5.11,-1.25; Kumasi:c@6.69,-1.62; Mole National Park:w@9.26,-1.85; Lake Volta=akosombo:w@6.3,0.06`],
  ['CI', 'Ivory Coast', 'XOF', 'b', 'cote d\'ivoire', `Abidjan:c@5.35,-4; Grand-Bassam:hb@5.21,-3.74`],
  ['SN', 'Senegal', 'XOF', 'b', '', `Dakar=goree island,lac rose:cb@14.69,-17.44; Saint-Louis#saint-louis-senegal:h@16.03,-16.5; Saly=mbour:b@14.45,-17.02; Casamance=cap
skirring:b@12.39,-16.75`],
  ['GM', 'Gambia', 'GMD', 'bw', 'the gambia', `Kololi=serekunda:b@13.45,-16.72`],
  ['GN', 'Guinea', 'GNF', 'w', '', ``],
  ['GW', 'Guinea-Bissau', 'XOF', 'i', '', `Bijagos Islands=bijagos:iw@11.28,-15.84`],
  ['SL', 'Sierra Leone', 'SLE', 'b', '', `Freetown=river number 2:b@8.49,-13.24`],
  ['LR', 'Liberia', 'LRD', 'b', '', ``],
  ['TG', 'Togo', 'XOF', 'b', '', `Lomé:cb@6.13,1.22`],
  ['BJ', 'Benin', 'XOF', 'h', '', `Ouidah:h@6.36,2.09; Ganvie=cotonou:h@6.47,2.41`],
  ['BF', 'Burkina Faso', 'XOF', 'h', '', ``],
  ['ML', 'Mali', 'XOF', 'h', '', `Timbuktu=tombouctou:hd@16.77,-3.01; Djenne:h@13.91,-4.55`],
  ['NE', 'Niger', 'XOF', 'd', '', `Agadez:hd@16.97,7.99`],
  ['TD', 'Chad', 'XAF', 'd', '', `Ennedi Plateau=ennedi:d@17.04,21.86`],
  ['MR', 'Mauritania', 'MRU', 'd', '', `Chinguetti=iron ore train:hd@20.46,-12.36`],
  ['CV', 'Cape Verde', 'CVE', 'ib', 'cabo verde', `Sal=santa maria:ib@16.73,-22.93; Boa Vista#boa-vista-cape-verde:ib@16.1,-22.81; Santo Antao:it@17.07,-25.17`],
  ['ZA', 'South Africa', 'ZAR', 'w', '', `Cape Town=table mountain,robben island:cb@-33.93,18.42; Kruger National Park=kruger,skukuza:w@-24.99,31.59; Garden Route=knysna,plettenberg
bay,tsitsikamma:rb@-34.04,23.05; Johannesburg=soweto:c@-26.2,28.04; Stellenbosch=cape winelands,franschhoek:w@-33.93,18.87; Durban:b@-29.86,31.03;
Drakensberg=tugela falls,amphitheatre:tm@-28.94,29.24; Blyde River Canyon=panorama route,graskop:rw@-24.57,30.8; Hermanus:w@-34.42,19.23; Cape of Good
Hope=cape point,boulders beach:w@-34.36,18.47; Sun City=pilanesberg:w@-25.34,27.09; Wild Coast=coffee bay:b@-31.98,29.15; Pretoria:c@-25.74,28.19;
Addo Elephant Park=addo:w@-33.48,25.75; *Western Cape:b`],
  ['NA', 'Namibia', 'NAD', 'dw', '', `Sossusvlei=deadvlei,sesriem,namib desert:d@-24.73,15.34; Etosha=etosha national park:w@-18.86,16.33; Swakopmund=walvis bay:db@-22.68,14.53;
Windhoek:c@-22.56,17.08; Fish River Canyon:t@-27.62,17.6; Damaraland=twyfelfontein,spitzkoppe:d@-20.59,14.37; Skeleton Coast:d@-20,13.33;
Kolmanskop=luderitz:h@-26.7,15.23`],
  ['BW', 'Botswana', 'BWP', 'w', '', `Okavango Delta=maun,moremi:w@-19.28,22.9; Chobe National Park=chobe,kasane:w@-18.64,24.4; Makgadikgadi Pans=makgadikgadi:dw@-20.79,25.29`],
  ['ZW', 'Zimbabwe', 'USD', 'w', '', `Victoria Falls=vic falls:w@-17.92,25.86; Hwange=hwange national park:w@-19.1,26.6; Great Zimbabwe:h@-20.27,30.93; Mana Pools:w@-15.95,29.41`],
  ['ZM', 'Zambia', 'ZMW', 'w', '', `Livingstone=devils pool:w@-17.84,25.85; South Luangwa:w@-13.08,31.72; Lusaka:c@-15.41,28.29; Lower Zambezi:w@-15.4,29.6`],
  ['MW', 'Malawi', 'MWK', 'w', '', `Lake Malawi=cape maclear,nkhata bay:wb@-14.02,34.84; Mount Mulanje:t@-15.95,35.6`],
  ['MZ', 'Mozambique', 'MZN', 'b', '', `Bazaruto=vilankulo:ib@-21.6,35.47; Tofo=inhambane:b@-23.85,35.55; Maputo:c@-25.97,32.58; Ilha de Moçambique#ilha-de-mozambique=mozambique
island:ih@-15.04,40.73; Quirimbas=pemba mozambique:ib@-12.43,40.59`],
  ['MG', 'Madagascar', 'MGA', 'w', '', `Avenue of the Baobabs=morondava,baobabs:w@-20.25,44.42; Nosy Be:ib@-13.32,48.26; Antananarivo:c@-18.91,47.54; Tsingy de
Bemaraha=tsingy:tw@-18.76,44.72; Isalo:t@-22.55,45.4; Andasibe:w@-18.94,48.42; Ile Sainte-Marie:ib@-16.9,49.9`],
  ['MU', 'Mauritius', 'MUR', 'ib', '', `Le Morne=le morne brabant:tb@-20.45,57.32; Grand Baie:b@-20.02,57.58; Flic en Flac:b@-20.27,57.37; Ile aux Cerfs:ib@-20.27,57.8; Chamarel=black river
gorges:w@-20.43,57.37; Rodrigues:i@-19.71,63.43`],
  ['SC', 'Seychelles', 'SCR', 'ib', '', `Mahé#mahe-seychelles=mahe island,beau vallon:ib@-4.68,55.49; La Digue=anse source d'argent:ib@-4.36,55.84; Praslin=vallee de mai:ib@-4.33,55.74`],
  ['RE', 'Réunion', 'EUR', 'it', 'reunion island', `Piton de la Fournaise:t@-21.24,55.71; Cilaos=mafate,salazie:t@-21.14,55.47`],
  ['KM', 'Comoros', 'KMF', 'i', '', ``],
  ['LS', 'Lesotho', 'LSL', 'mt', '', `Sani Pass=semonkong,maletsunyane falls:mr@-29.6,29.29`],
  ['SZ', 'Eswatini', 'SZL', 'w', 'swaziland', ``],
  ['AO', 'Angola', 'AOA', 'w', '', `Luanda=kissama:c@-8.84,13.23; Kalandula Falls:w@-9.07,16`],
  ['US', 'United States', 'USD', 'chw', 'usa,us,america,united states of america', `New York City=new york,nyc,manhattan,statue of liberty,times square:c@40.71,-74.01; Los Angeles=hollywood,santa monica,disneyland:cb@34.05,-118.24;
San Francisco=golden gate bridge,alcatraz:c@37.77,-122.42; Las Vegas=vegas:c@36.17,-115.14; Grand Canyon=grand canyon national park:tw@36.06,-112.14;
Yellowstone=yellowstone national park,old faithful:w@44.6,-110.55; Yosemite=half dome,yosemite national park:tw@37.75,-119.59; Miami=south
beach,everglades:b@25.77,-80.19; Orlando=disney world,walt disney world,universal orlando:c@28.54,-81.38; Hawaii=maui,big
island,kauai:ib@20.8,-156.33; Honolulu=oahu,waikiki:b@21.31,-157.86; Chicago:c@41.85,-87.65; Washington DC=washington d.c.,white
house,smithsonian:h@38.9,-77.04; Boston=freedom trail:h@42.36,-71.06; Seattle=space needle:c@47.61,-122.33; New Orleans=french quarter,mardi
gras:c@29.95,-90.08; Niagara Falls#niagara-falls-usa=niagara falls new york:w@43.08,-79.07; Zion=zion national park,angels
landing,springdale:tw@37.3,-113.03; Bryce Canyon:tw@37.59,-112.19; Antelope Canyon=page,horseshoe bend,lake powell:d@36.91,-111.46; Monument
Valley:dr@37,-110.17; Arches=moab,canyonlands,arches national park:dt@38.57,-109.55; Death Valley:d@36.45,-116.87; San Diego:b@32.72,-117.16; Big
Sur=pacific coast highway,california coast,monterey:rb@36.27,-121.81; Lake Tahoe=south lake tahoe:w@38.94,-119.98; Route 66=route sixty
six:r@35.19,-111.65; Alaska=denali,anchorage,seward:w@61.22,-149.9; Glacier National Park=going-to-the-sun road:tw@48.76,-113.79; Rocky Mountain
National Park=estes park:tm@40.34,-105.68; Denver:c@39.74,-104.98; Aspen=maroon bells:m@39.19,-106.82; Nashville:c@36.17,-86.78;
Austin:c@30.27,-97.74; San Antonio=the alamo:h@29.42,-98.49; Houston=nasa space center:c@29.76,-95.36; Dallas:c@32.78,-96.81; Philadelphia=liberty
bell:h@39.95,-75.16; Atlanta:c@33.75,-84.39; Savannah:h@32.08,-81.1; Charleston=charleston south carolina:hb@32.78,-79.93; Great Smoky Mountains=smoky
mountains,gatlinburg:tm@35.61,-83.49; Key West=florida keys:ib@24.56,-81.78; Portland#portland-oregon=columbia river gorge,multnomah
falls:cw@45.52,-122.68; Olympic National Park=olympic peninsula,forks:tw@47.8,-123.6; Mount Rainier:tm@46.85,-121.76; Mount Rushmore=black
hills,badlands:hw@43.88,-103.46; Grand Teton=jackson hole,jackson wyoming:tm@43.74,-110.8; Sedona:dt@34.87,-111.76;
Phoenix=scottsdale:cd@33.45,-112.07; Santa Fe#santa-fe-new-mexico=taos,white sands:hd@35.69,-105.94; Joshua Tree=palm springs:dt@33.87,-115.9; Sequoia
National Park=kings canyon,general sherman tree:tw@36.49,-118.57; Napa Valley=napa,sonoma:w@38.5,-122.27; Acadia=bar harbor,acadia national
park:tw@44.34,-68.27; Cape Cod=martha's vineyard,nantucket:b@41.67,-70.3; Salt Lake City=park city,antelope island:cm@40.76,-111.89;
Memphis=graceland:c@35.15,-90.05; Appalachian Trail:t@34.63,-84.19; Pacific Crest Trail=pct:t@32.59,-116.47; John Muir Trail=mount
whitney:t@36.58,-118.29; Blue Ridge Parkway=asheville,shenandoah:r@35.6,-82.55; Redwood National Park=redwoods,avenue of the giants:w@41.21,-124;
Crater Lake:w@42.94,-122.11; Vermont=stowe:w@44.47,-72.69; Hamptons=montauk,long island:b@40.96,-72.18; Detroit:c@42.33,-83.05;
Minneapolis:c@44.98,-93.26; Kauai Na Pali Coast=napali,hanalei:tb@22.17,-159.64; *California:br; *Florida:b; *Texas:c; *Colorado:m; *Utah:tw;
*Arizona:dw; *New England=fall foliage,new hampshire,maine:wr`],
  ['CA', 'Canada', 'CAD', 'wc', '', `Banff=lake louise,moraine lake,banff national park:tm@51.18,-115.57; Toronto=cn tower:c@43.65,-79.38; Vancouver=stanley park:c@49.25,-123.12; Niagara
Falls=horseshoe falls:w@43.09,-79.08; Montréal:c@45.51,-73.59; Quebec City=old quebec:h@46.81,-71.21; Jasper=icefields parkway,maligne
lake:mr@52.87,-118.08; Whistler:m@50.12,-122.95; Vancouver Island=tofino,victoria bc:ib@49.15,-125.91; Ottawa:c@45.41,-75.7; Halifax=peggys cove,nova
scotia,cabot trail:b@44.64,-63.58; Yukon=whitehorse,dawson city:w@60.72,-135.06; Churchill=polar bears:w@58.77,-94.17; Newfoundland=st johns,gros
morne:w@47.56,-52.71; Calgary=calgary stampede:c@51.05,-114.09; Yellowknife=aurora canada:w@62.45,-114.37; Prince Edward
Island=charlottetown,pei:ib@46.24,-63.13; Algonquin Park=algonquin,muskoka:w@45.55,-78.6; Yoho National Park=emerald lake:tw@51.4,-116.49; Victoria
British Columbia=butchart gardens:c@48.43,-123.37; Edmonton:c@53.55,-113.47; Winnipeg:c@49.88,-97.15; *British Columbia:mw; *Alberta=canadian
rockies:mr; *Ontario:w; *Quebec:h; *Atlantic Canada=new brunswick:r`],
  ['MX', 'Mexico', 'MXN', 'hb', '', `Mexico City=cdmx,teotihuacan,frida kahlo:ch@19.43,-99.13; Cancún=isla mujeres:b@21.17,-86.85; Tulum:hb@20.21,-87.46;
Chichén-Itzá=valladolid:h@20.68,-88.57; Playa del Carmen=riviera maya,cozumel:b@20.63,-87.08; Oaxaca=hierve el agua,monte alban:h@17.06,-96.72; San
Miguel de Allende:h@20.92,-100.74; Guanajuato:h@21.02,-101.26; Los Cabos=cabo san lucas,cabo:b@22.89,-109.92; Puerto
Vallarta=sayulita:b@20.62,-105.23; Guadalajara=tequila:c@20.67,-103.35; San Cristóbal de las Casas=chiapas,palenque:h@16.73,-92.64;
Mérida#merida-mexico=uxmal,yucatan:h@20.97,-89.62; Copper Canyon=barrancas del cobre,el chepe:mr@27.52,-107.77; Bacalar:w@18.68,-88.39; Puerto
Escondido:b@15.86,-97.07; Holbox:ib@21.52,-87.38; La Paz#la-paz-mexico=baja california,espiritu santo:b@24.14,-110.31; Puebla=cholula:h@19.05,-98.21;
Monterrey#monterrey-mexico:cm@25.67,-100.31; Acapulco:b@16.86,-99.88; *Yucatan Peninsula=quintana roo:bh; *Baja California:rb`],
  ['GT', 'Guatemala', 'GTQ', 'hm', '', `Antigua Guatemala=acatenango,volcan de fuego:ht@14.56,-90.73; Tikal=isla de flores:h@17.22,-89.62; Lake Atitlan=atitlan,panajachel,san pedro la
laguna:w@14.69,-91.2; Semuc Champey=lanquin:w@15.53,-89.96; Chichicastenango:h@14.94,-91.11`],
  ['BZ', 'Belize', 'BZD', 'bw', '', `Caye Caulker=great blue hole,ambergris caye,san pedro belize:ib@17.74,-88.02; San Ignacio=caracol,atm cave:h@17.16,-89.07; Placencia:b@16.51,-88.37`],
  ['HN', 'Honduras', 'HNL', 'b', '', `Roatan=utila:ib@16.33,-86.52; Copan Ruinas=copan:h@14.84,-89.16`],
  ['SV', 'El Salvador', 'USD', 'b', '', `El Tunco=la libertad,surf city:b@13.49,-89.38; Santa Ana Volcano:t@13.85,-89.63; Suchitoto:h@13.94,-89.03`],
  ['NI', 'Nicaragua', 'NIO', 'bh', '', `Granada#granada-nicaragua:h@11.93,-85.96; Ometepe:it@11.49,-85.55; San Juan del Sur:b@11.25,-85.87; León#leon-nicaragua=cerro negro:h@12.43,-86.88;
Corn Islands:ib@12.17,-83.04`],
  ['CR', 'Costa Rica', 'CRC', 'w', '', `La Fortuna=arenal,arenal volcano:w@10.47,-84.65; Manuel Antonio=quepos:wb@9.39,-84.14; Monteverde:w@10.31,-84.82;
Tamarindo=guanacaste,papagayo:b@10.3,-85.84; Tortuguero:w@10.54,-83.5; Santa Teresa=montezuma:b@9.65,-85.17; Corcovado=drake bay,osa
peninsula:tw@8.55,-83.57; Puerto Viejo=cahuita:b@9.66,-82.75; San José#san-jose-costa-rica:c@9.93,-84.08`],
  ['PA', 'Panama', 'PAB', 'bw', '', `Panama City=panama canal,casco viejo:c@8.98,-79.52; Bocas del Toro:ib@9.34,-82.24; San Blas Islands=guna yala:ib@9.57,-78.82; Boquete=volcan
baru:m@8.78,-82.44`],
  ['CU', 'Cuba', 'CUP', 'hb', '', `Havana=la habana:h@23.13,-82.38; Varadero:b@23.16,-81.24; Trinidad#trinidad-cuba:h@21.8,-79.98; Viñales:w@22.62,-83.71; Cienfuegos:h@22.15,-80.45;
Santiago de Cuba:h@20.02,-75.82; Cayo Coco:ib@22.51,-78.51`],
  ['JM', 'Jamaica', 'JMD', 'b', '', `Montego Bay:b@18.47,-77.92; Negril:b@18.27,-78.35; Ocho Rios=dunns river falls:w@18.41,-77.1; Kingston=bob marley museum:c@17.97,-76.79; Blue
Mountains#blue-mountains-jamaica:t@18.05,-76.58`],
  ['DO', 'Dominican Republic', 'DOP', 'b', '', `Punta Cana=bavaro:b@18.58,-68.4; Samaná=las terrenas:b@19.2,-69.33; Santo Domingo:h@18.47,-69.89; Puerto Plata=cabarete:b@19.79,-70.69`],
  ['HT', 'Haiti', 'HTG', 'h', '', `Citadelle Laferriere=cap-haitien,labadee:h@19.57,-72.24`],
  ['PR', 'Puerto Rico', 'USD', 'b', '', `San Juan=old san juan:hb@18.47,-66.11; El Yunque:tw@18.31,-65.79; Vieques=culebra:ib@18.15,-65.44; Rincon=isabela:b@18.34,-67.25`],
  ['BS', 'Bahamas', 'BSD', 'ib', 'the bahamas', `Nassau=paradise island,atlantis:b@25.06,-77.34; Exuma=pig beach,staniel cay:ib@23.62,-75.97; Harbour Island=eleuthera:ib@25.5,-76.64`],
  ['BB', 'Barbados', 'BBD', 'b', '', `Bridgetown:b@13.11,-59.62`],
  ['LC', 'Saint Lucia', 'XCD', 'b', 'st lucia', `Pitons=soufriere,gros piton:tb@13.81,-61.06`],
  ['GD', 'Grenada', 'XCD', 'b', '', ``],
  ['VC', 'Saint Vincent and the Grenadines', 'XCD', 'ib', '', `Bequia=tobago cays,mustique:ib@13.01,-61.24`],
  ['AG', 'Antigua and Barbuda', 'XCD', 'ib', 'antigua', ``],
  ['DM', 'Dominica', 'XCD', 'tw', '', `Boiling Lake=waitukubuli:t@15.32,-61.29`],
  ['KN', 'Saint Kitts and Nevis', 'XCD', 'ib', 'st kitts', ``],
  ['TT', 'Trinidad and Tobago', 'TTD', 'b', '', `Tobago:ib@11.25,-60.68; Port of Spain:c@10.67,-61.52`],
  ['AW', 'Aruba', 'AWG', 'b', '', ``],
  ['CW', 'Curaçao', 'USD', 'b', '', `Willemstad:hb@12.12,-68.89`],
  ['BQ', 'Bonaire', 'USD', 'b', '', ``],
  ['KY', 'Cayman Islands', 'KYD', 'b', '', ``],
  ['TC', 'Turks and Caicos Islands', 'USD', 'b', 'providenciales,grace bay,turks and caicos', ``],
  ['VG', 'British Virgin Islands', 'USD', 'ib', '', `Virgin Gorda=the baths:ib@18.49,-64.39`],
  ['VI', 'U.S. Virgin Islands', 'USD', 'ib', 'st thomas,st john', ``],
  ['SX', 'Sint Maarten', 'USD', 'b', 'maho beach,st maarten,saint martin', ``],
  ['MQ', 'Martinique', 'EUR', 'b', '', ``],
  ['GP', 'Guadeloupe', 'EUR', 'b', '', ``],
  ['BM', 'Bermuda', 'BMD', 'b', '', ``],
  ['BL', 'Saint Barthélemy', 'EUR', 'b', 'st barts,st barths', ``],
  ['AI', 'Anguilla', 'XCD', 'b', '', ``],
  ['MS', 'Montserrat', 'XCD', 'm', '', ``],
  ['PE', 'Peru', 'PEN', 'htm', '', `Machu Picchu=aguas calientes,inca trail,machupicchu:th@-13.16,-72.55; Cusco=cuzco,sacred valley,ollantaytambo:h@-13.53,-71.97;
Lima=miraflores:c@-12.04,-77.03; Rainbow Mountain=vinicunca:tm@-13.87,-71.3; Lake Titicaca=puno,uros islands:w@-15.84,-70.02; Huaraz=huascaran,laguna
69,santa cruz trek:tm@-9.53,-77.53; Arequipa=colca canyon:hm@-16.4,-71.54; Nazca=nazca lines:h@-14.83,-74.94; Huacachina=ica,paracas:d@-14.09,-75.76;
Iquitos=peruvian amazon:w@-3.75,-73.25; Máncora:b@-4.11,-81.05; Trujillo#trujillo-peru=chan chan:h@-8.11,-79.03; Salkantay=salkantay
trek:t@-13.33,-72.54; Kuelap=chachapoyas,gocta:h@-6.42,-77.92; Puerto Maldonado=tambopata:w@-12.59,-69.2`],
  ['BR', 'Brazil', 'BRL', 'bwc', '', `Rio de Janeiro=rio,christ the redeemer,copacabana,ipanema:cb@-22.91,-43.18; Iguazu Falls#iguazu-falls-brazil=foz do iguacu,iguacu:w@-25.69,-54.44; São
Paulo:c@-23.55,-46.64; Salvador=bahia,pelourinho:hb@-12.98,-38.49; Fernando de Noronha:ib@-3.85,-32.42; Amazon
Rainforest=amazon,manaus:w@-3.12,-60.02; Lencois Maranhenses=barreirinhas:d@-2.54,-43.03; Florianópolis:b@-27.6,-48.55; Paraty=ilha
grande:hb@-23.22,-44.71; Jericoacoara=jeri:b@-2.8,-40.51; Chapada Diamantina=lencois:tw@-12.56,-41.39; Pantanal=bonito brazil:w@-19,-57.65; Ouro
Preto:h@-20.39,-43.51; Recife=olinda,porto de galinhas:b@-8.05,-34.88; Brasília:c@-15.78,-47.93; Natal=pipa:b@-5.79,-35.21; Buzios:b@-22.75,-41.88;
Fortaleza:b@-3.72,-38.54; Chapada dos Veadeiros=alto paraiso:tw@-14.13,-47.52; Curitiba:c@-25.43,-49.27; Belém#belem-brazil:w@-1.46,-48.5;
Gramado:h@-29.38,-50.87; *Amazonas=brazilian amazon:w; *Northeast Brazil:b`],
  ['AR', 'Argentina', 'ARS', 'mw', '', `Buenos Aires=la boca:c@-34.61,-58.38; Patagonia=el calafate,perito moreno:tw@-50.34,-72.27; El Chalten=fitz roy,cerro torre:t@-49.33,-72.89; Iguazu
Falls=puerto iguazu,iguassu:w@-25.6,-54.57; Bariloche=san carlos de bariloche,seven lakes argentina:mw@-41.15,-71.31;
Mendoza=aconcagua:mt@-32.89,-68.85; Ushuaia=end of the world:w@-54.81,-68.32; Salta=cafayate:h@-24.79,-65.41;
Jujuy=purmamarca,humahuaca:mr@-23.75,-65.5; Córdoba#cordoba-argentina:c@-31.42,-64.18; Peninsula Valdes=puerto madryn:w@-42.77,-65.04;
Rosario:c@-32.95,-60.64; Tigre:w@-34.43,-58.58; *Tierra del Fuego:w`],
  ['CL', 'Chile', 'CLP', 'mw', '', `Torres del Paine=w trek,puerto natales:t@-51,-73.09; Atacama Desert=san pedro de atacama,atacama:d@-22.91,-68.2; Santiago=santiago de
chile:c@-33.45,-70.67; Easter Island=rapa nui,moai:ih@-27.13,-109.35; Valparaíso=vina del mar:hb@-33.04,-71.63; Pucón=villarrica:tm@-39.28,-71.95;
Chiloe=castro:i@-42.48,-73.76; Carretera Austral=marble caves,coyhaique:r@-45.57,-72.07; Punta Arenas=isla magdalena:w@-53.16,-70.91; Puerto
Varas=osorno volcano:w@-41.32,-72.99; Iquique=arica:bd@-20.21,-70.15`],
  ['BO', 'Bolivia', 'BOB', 'mh', '', `Salar de Uyuni=uyuni,uyuni salt flats,salt flats:d@-20.13,-67.49; La Paz=death road,huayna potosi:cm@-16.5,-68.15; Copacabana#copacabana-bolivia=isla
del sol:w@-16.17,-69.09; Sucre:h@-19.03,-65.26; Potosí:h@-19.58,-65.75; Rurrenabaque=madidi:w@-14.44,-67.53; Santa Cruz de la
Sierra=samaipata:c@-17.79,-63.18`],
  ['CO', 'Colombia', 'COP', 'cb', '', `Cartagena=rosario islands:hb@10.39,-75.51; Medellin=guatape,comuna 13:c@6.24,-75.58; Bogotá=monserrate:c@4.61,-74.08; Santa Marta=tayrona,minca,ciudad
perdida,lost city trek:tb@11.24,-74.19; Salento=cocora valley:w@4.64,-75.57; San Andrés=providencia:ib@12.58,-81.7; Cali:c@3.43,-76.52; Villa de
Leyva:h@5.63,-73.52; San Gil=barichara:w@6.56,-73.14; Leticia:w@-4.21,-69.94; Caño Cristales=la macarena:w@2.26,-73.79; Desierto de la
Tatacoa=tatacoa:d@3.23,-75.17`],
  ['EC', 'Ecuador', 'USD', 'wm', '', `Galapagos Islands=galapagos,puerto ayora:iw@-0.74,-90.31; Quito=mitad del mundo:h@-0.23,-78.52; Baños=banos de agua santa:w@-1.4,-78.42;
Cotopaxi:t@-0.68,-78.44; Cuenca=cajas:h@-2.9,-79; Montanita:b@-1.83,-80.75; Quilotoa:t@-0.86,-78.9; Mindo:w@-0.05,-78.77; Guayaquil:c@-2.2,-79.89;
Otavalo:h@0.23,-78.26; Tena=yasuni,ecuadorian amazon:w@-1,-77.81; Chimborazo=riobamba:tm@-1.47,-78.82`],
  ['VE', 'Venezuela', 'VES', 'w', '', `Angel Falls=canaima,salto angel:w@5.97,-62.54; Los Roques:ib@11.85,-66.76; Margarita Island:ib@11,-63.9; Mérida#merida-venezuela:m@8.6,-71.14; Mount
Roraima=roraima:t@5.14,-60.76`],
  ['UY', 'Uruguay', 'UYU', 'b', '', `Montevideo:c@-34.9,-56.19; Punta del Este:b@-34.95,-54.93; Colonia del Sacramento:h@-34.46,-57.84; Cabo Polonio:b@-34.4,-53.79`],
  ['PY', 'Paraguay', 'PYG', 'c', '', `Asunción:c@-25.29,-57.65; Encarnación=trinidad jesuit missions:h@-27.33,-55.87`],
  ['GY', 'Guyana', 'GYD', 'w', '', `Kaieteur Falls=kaieteur:w@5.18,-59.48`],
  ['SR', 'Suriname', 'SRD', 'w', '', `Paramaribo:h@5.87,-55.17`],
  ['GF', 'French Guiana', 'EUR', 'w', '', `Kourou=devils island:h@5.16,-52.64`],
  ['FK', 'Falkland Islands', 'FKP', 'w', '', ``],
  ['AU', 'Australia', 'AUD', 'bw', '', `Sydney=opera house,bondi beach:cb@-33.87,151.21; Melbourne:c@-37.81,144.96; Great Ocean Road=twelve apostles,12 apostles:r@-38.66,143.1; Great Barrier
Reef=cairns,port douglas:w@-16.92,145.77; Uluru=ayers rock,alice springs,kata tjuta:d@-25.34,131.04; Gold Coast=surfers paradise:b@-28,153.43;
Whitsundays=whitehaven beach,airlie beach,hamilton island:ib@-20.27,148.72; Tasmania=hobart,cradle mountain:tw@-42.88,147.33;
Brisbane:c@-27.47,153.03; Perth=rottnest island:c@-31.95,115.86; Byron Bay:b@-28.65,153.61; Blue Mountains=three sisters,katoomba:tw@-33.71,150.31;
Fraser Island=kgari:ib@-25.24,153.13; Adelaide=barossa valley:c@-34.93,138.6; Kangaroo Island:iw@-35.78,137.21;
Kakadu=darwin,litchfield:w@-12.67,132.84; Ningaloo Reef=exmouth:w@-21.93,114.13; Kimberley=broome:r@-17.96,122.24; Margaret River:w@-33.96,115.08;
Canberra:c@-35.28,149.13; Noosa=sunshine coast:b@-26.39,153.09; Philip Island=phillip island,penguin parade:w@-38.48,145.23; Hunter
Valley:w@-32.78,151.29; Daintree=cape tribulation:w@-16.09,145.46; Lord Howe Island:it@-31.55,159.08; Overland Track:t@-41.65,145.95; Coober
Pedy:d@-29.01,134.75; Jervis Bay=hyams beach:b@-35.05,150.68; *Queensland:b; *New South Wales:b; *Western Australia:r; *Northern Territory:d;
*Victoria#victoria-australia:r; *South Australia:r`],
  ['NZ', 'New Zealand', 'NZD', 'mw', '', `Queenstown=wanaka,milford road:m@-45.03,168.66; Milford Sound=fiordland,te anau,milford track:tw@-44.67,167.93; Auckland=waiheke
island:c@-36.85,174.76; Hobbiton=matamata:w@-37.87,175.68; Rotorua:w@-38.14,176.25; Tongariro=tongariro alpine crossing,mount doom:t@-39.2,175.58;
Mount Cook=aoraki,lake pukaki,tekapo,lake tekapo:tm@-43.73,170.1; Christchurch:c@-43.53,172.63; Wellington:c@-41.29,174.78; Bay of Islands=paihia,cape
reinga:b@-35.28,174.09; Kaikoura:w@-42.4,173.68; Abel Tasman=abel tasman national park,nelson new zealand:tb@-40.93,173.01; Franz Josef Glacier=fox
glacier:m@-43.39,170.18; Coromandel=cathedral cove,hot water beach:b@-36.83,175.79; Waitomo Caves=waitomo:w@-38.26,175.1; Lake
Taupo=taupo:w@-38.69,176.07; Dunedin=otago peninsula:c@-45.87,170.5; Stewart Island:iw@-46.9,168.13; *South Island:mr; *North Island:r`],
  ['FJ', 'Fiji', 'FJD', 'ib', '', `Nadi=denarau:b@-17.8,177.42; Mamanuca Islands=cloudbreak:ib@-17.67,177.1; Yasawa Islands=blue lagoon fiji:ib@-16.9,177.4; Coral
Coast#coral-coast-fiji:b@-18.18,177.55; Taveuni:iw@-16.85,-179.97; Suva:c@-18.14,178.43`],
  ['PF', 'French Polynesia', 'XPF', 'ib', 'tahiti', `Bora Bora:ib@-16.5,-151.74; Moorea:ib@-17.54,-149.83; Rangiroa:iw@-14.98,-147.62; Huahine:ib@-16.8,-150.99`],
  ['WS', 'Samoa', 'WST', 'ib', '', `To Sua Ocean Trench=upolu:w@-14.02,-171.63`],
  ['TO', 'Tonga', 'TOP', 'iw', '', `Vavau=swim with whales:iw@-18.65,-173.98`],
  ['VU', 'Vanuatu', 'VUV', 'i', '', `Tanna=mount yasur:it@-19.53,169.45; Espiritu Santo#espiritu-santo-vanuatu=champagne beach:ib@-15.51,167.18`],
  ['SB', 'Solomon Islands', 'SBD', 'iw', '', ``],
  ['PG', 'Papua New Guinea', 'PGK', 'wt', '', `Kokoda Track=kokoda trail:t@-9.32,147.52; Mount Hagen=goroka:m@-5.86,144.23; Tufi:w@-9.08,149.32`],
  ['NC', 'New Caledonia', 'XPF', 'b', '', `Isle of Pines:ib@-22.62,167.48`],
  ['CK', 'Cook Islands', 'NZD', 'ib', '', `Aitutaki:ib@-18.86,-159.79; Rarotonga:ib@-21.23,-159.78`],
  ['PW', 'Palau', 'USD', 'iw', 'jellyfish lake,rock islands,koror', ``],
  ['FM', 'Micronesia', 'USD', 'iw', 'chuuk,yap,pohnpei', ``],
  ['GU', 'Guam', 'USD', 'b', '', ``],
  ['MP', 'Northern Mariana Islands', 'USD', 'b', 'saipan', ``],
  ['MH', 'Marshall Islands', 'USD', 'i', '', ``],
  ['KI', 'Kiribati', 'AUD', 'i', '', ``],
  ['NR', 'Nauru', 'AUD', 'i', '', ``],
  ['TV', 'Tuvalu', 'AUD', 'i', '', ``],
  ['NU', 'Niue', 'NZD', 'i', '', ``],
  ['AS', 'American Samoa', 'USD', 'i', '', ``],
  ['AQ', 'Antarctica', 'USD', 'w', '', `Antarctic Peninsula=drake passage,deception island:w@-64.25,-61; South Pole:w@-90,0; South Georgia:w@-54.28,-36.51`],
  ['GI', 'Gibraltar', 'GIP', 'h', 'rock of gibraltar', ``],
  ['IM', 'Isle of Man', 'GBP', 'i', '', ``],
  ['JE', 'Jersey', 'GBP', 'ib', 'channel islands', ``],
  ['GG', 'Guernsey', 'GBP', 'ib', 'sark,herm', ``],
  ['EH', 'Western Sahara', 'MAD', 'd', 'dakhla', ``],
];

const slug = (text: string) =>
  text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '');

type Around = Pick<Place, 'region' | 'country' | 'countryCode' | 'currency'>;

function read(text: string, around: Around): Place {
  const area = text.startsWith('*');
  const [, title, other, letters, lat, lng] = /^\*?([^=:]+)(?:=([^:]+))?:([a-z]+)(?:@(-?[\d.]+),(-?[\d.]+))?$/.exec(text)!;
  const [name, key] = title.split('#');
  return {
    ...around,
    key: key ?? slug(name),
    name,
    kinds: [...letters].map(l => KINDS[l]),
    lat: lat == null ? null : Number(lat),
    lng: lng == null ? null : Number(lng),
    aliases: other ? other.split(',') : [],
    ...(area ? { area: 'region' as const } : null),
  };
}

const list = (places: string) => places.split(';').map(p => p.trim().replace(/\s+/g, ' ')).filter(Boolean);

function readAll(): Place[] {
  const out: Place[] = [];
  const free = (key: string, or: string) => (getDestination(key) ? or : key);
  for (const [countryCode, country, currency, letters, other, places] of COUNTRIES) {
    // Bhutan's guide is about the whole country.
    if (!DESTINATIONS.some(d => d.name === country)) out.push({
      key: free(slug(country), `country-${countryCode.toLowerCase()}`),
      name: country, region: '', country, countryCode, currency,
      kinds: [...letters].map(l => KINDS[l]),
      lat: null, lng: null,
      aliases: other ? other.split(',') : [],
      area: 'country',
    });
    if (countryCode === 'IN') {
      for (const [region, itself, inside] of INDIA) {
        const around = { region, country, countryCode, currency };
        if (itself) out.push({ ...read(itself, around), area: 'state' });
        for (const p of list(inside)) out.push(read(p, around));
      }
    }
    for (const p of list(places)) out.push(read(p, { region: '', country, countryCode, currency }));
  }
  return out;
}

let all: Place[] | null = null;
/** Every light place, read once when first needed. In each country: the country, then its places, the best known first. */
export function worldPlaces(): Place[] {
  return (all ??= readAll());
}
