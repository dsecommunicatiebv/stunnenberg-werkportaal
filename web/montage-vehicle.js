// Vehicle fields shared by the desktop and mobile montage reports.
const MontageVehicle=(()=>{
 const text=value=>String(value??'').trim();
 const vehicleKeys=['merk','type','kenteken','chassisnummer','meldcode','contractnummer'];
 const vehicleLabels=['VoertuigID','Merk','Type','Kenteken','Chassisnummer','Meldcode','Contractnummer'];
 const vehicleValue=(...values)=>values.map(text).find(value=>value&&value!=='0'&&value!=='—'&&value!=='-')||'';
 const vehicleId=record=>vehicleValue(record?.vehicleData?.voertuigid,record?.vehicleId,record?.voertuigid,record?.voertuigId);
 const vehicleWork=record=>!!record?.vehicleCalculation||[record?.werksoort,record?.workType,record?.workSoort,record?.type,record?.action].some(value=>['voertuig','vehicle','voertuigbelettering','wrap'].includes(text(value).toLowerCase()));

 function vehicleDetails(records){
  const id=vehicleValue(...records.map(vehicleId));
  const sources=records.filter(record=>!id||!vehicleId(record)||vehicleId(record)===id);
  const saved=sources.filter(record=>record.vehicleUpdatedAt&&record.vehicleData).sort((a,b)=>b.vehicleUpdatedAt.localeCompare(a.vehicleUpdatedAt))[0];
  if(saved)return [id,...vehicleKeys.map(key=>text(saved.vehicleData[key]))];
   const value=(nested,fields)=>vehicleValue(...sources.flatMap(record=>[
   ...[record.vehicleData,record.vehicleSpecs,record.customerInput?.vehicleSpecs].filter(Boolean).flatMap(spec=>nested.map(key=>spec[key])),
   ...fields.flatMap(key=>[record[key],record.customerInput?.[key]])
  ]));
  const fields=[
   id,
   value(['merk','make'],['merk','vehicleMake']),
   value(['type','model'],['vehicleModel']),
   value(['kenteken','plate'],['kenteken','vehiclePlate']),
   value(['chassisnummer','chassinummer','vin'],['chassisnummer','chassinummer','vin']),
   value(['meldcode'],['meldcode']),
   value(['contractnummer'],['contractnummer'])
  ];
  return fields.some(Boolean)||sources.some(vehicleWork)?fields:null;
 }

 return {vehicleKeys,vehicleLabels,vehicleValue,vehicleId,vehicleWork,vehicleDetails};
})();
