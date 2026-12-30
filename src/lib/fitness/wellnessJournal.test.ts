import { wellnessDay, parseWellnessMinutes, wellnessTotals } from './wellnessJournal';
test('missing data is not converted to a recorded zero',()=>{expect(parseWellnessMinutes('')).toBeNull();expect(parseWellnessMinutes('0')).toBe(0);expect(parseWellnessMinutes('25')).toBe(25);});
test('invalid activity durations fail',()=>{for(const v of ['-1','1.5','1441','bogus'])expect(()=>parseWellnessMinutes(v)).toThrow();});
test('weekly totals count basketball days not entries with no activity',()=>expect(wellnessTotals([{basketball_minutes:20,mobility_minutes:10,recovery_minutes:null},{basketball_minutes:null,mobility_minutes:5,recovery_minutes:15}])).toEqual({basketballDays:1,mobilityMinutes:15,recoveryMinutes:15}));
test('date is local calendar date',()=>expect(wellnessDay(new Date(2026,11,30,23,59))).toBe('2026-12-30'));
