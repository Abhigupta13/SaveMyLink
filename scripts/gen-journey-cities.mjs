import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const rows = `Gurgaon,28.4595,77.0266
Faridabad,28.4089,77.3178
Ghaziabad,28.6692,77.4538
Noida,28.5355,77.3910
Rohtak,28.8955,76.6066
Hisar,29.1492,75.7217
Karnal,29.6857,76.9905
Panipat,29.3909,76.9635
Ambala,30.3782,76.7767
Dehradun,30.3165,78.0322
Haridwar,29.9457,78.1642
Rishikesh,30.0869,78.2676
Shimla,31.1048,77.1734
Manali,32.2432,77.1892
Jispa,32.5440,77.1330
Chandigarh,30.7333,76.7794
Ludhiana,30.9010,75.8573
Amritsar,31.6340,74.8723
Jammu,32.7266,74.8570
Srinagar,34.0837,74.7973
Leh,34.1526,77.5771
Aligarh,27.8974,78.0880
Mathura,27.4924,77.6737
Agra,27.1767,78.0081
Meerut,28.9845,77.7064
Bareilly,28.3670,79.4304
Moradabad,28.8389,78.7378
Lucknow,26.8467,80.9462
Kanpur,26.4499,80.3319
Allahabad,25.4358,81.8463
Varanasi,25.3176,82.9739
Gorakhpur,26.7606,83.3732
Patna,25.5941,85.1376
Ranchi,23.3441,85.3096
Jamshedpur,22.8046,86.2029
Dhanbad,23.7957,86.4304
Bhubaneswar,20.2961,85.8245
Cuttack,20.4625,85.8830
Rourkela,22.2604,84.8536
Raipur,21.2514,81.6296
Bilaspur,22.0797,82.1391
Bhopal,23.2599,77.4126
Indore,22.7196,75.8577
Jabalpur,23.1815,79.9864
Gwalior,26.2183,78.1828
Ujjain,23.1765,75.7885
Nagpur,21.1458,79.0882
Nashik,19.9975,73.7898
Aurangabad,19.8762,75.3433
Pune,18.5204,73.8567
Mumbai,19.0760,72.8777
Thane,19.2183,72.9781
Surat,21.1702,72.8311
Vadodara,22.3072,73.1812
Ahmedabad,23.0225,72.5714
Rajkot,22.3039,70.8022
Gandhinagar,23.2156,72.6369
Jaipur,26.9124,75.7873
Jodhpur,26.2389,73.0243
Udaipur,24.5854,73.7125
Kota,25.2138,75.8648
Ajmer,26.4499,74.6399
Bikaner,28.0229,73.3119
Alwar,27.5530,76.6346
Bhiwadi,28.2088,76.8606
Sawai Madhopur,26.0170,76.3565
Jaisalmer,26.9157,70.9083
Delhi,28.6139,77.2090
Goa,15.2993,74.1240
Panaji,15.4909,73.8278
Kochi,9.9312,76.2673
Thiruvananthapuram,8.5241,76.9366
Coimbatore,11.0168,76.9558
Chennai,13.0827,80.2707
Bengaluru,12.9716,77.5946
Mysuru,12.2958,76.6394
Hyderabad,17.3850,78.4867
Vijayawada,16.5062,80.6480
Visakhapatnam,17.6868,83.2185
Kolkata,22.5726,88.3639
Guwahati,26.1445,91.7362
Dubai,25.2048,55.2708
Singapore,1.3521,103.8198
Bangkok,13.7563,100.5018`;

const cities = rows
  .trim()
  .split('\n')
  .map(line => {
    const [n, lat, lng] = line.split(',');
    return { n, lat: +lat, lng: +lng };
  });

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'src/data/journey-cities.json');
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(cities));
console.log(`Wrote ${cities.length} cities → ${out}`);