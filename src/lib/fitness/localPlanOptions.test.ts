import { localPlanOptions } from './localPlanOptions';
test('no disclosed equipment never means unrestricted catalog',()=>expect(localPlanOptions({training_level:'beginner'})).toMatchObject({options:{equipmentSlugs:['bodyweight'],difficulty:'beginner',count:4}}));
test('recognized difficulty and equipment are used',()=>expect(localPlanOptions({training_level:'intermediate',session_duration_minutes:60,equipment_access:['Dumbbell','Dumbbell']})).toMatchObject({options:{difficulty:'intermediate',count:6,equipmentSlugs:['bodyweight','dumbbell']}}));
test('medical limitations require manual review, never a guessed plan',()=>expect(localPlanOptions({injuries_limitations:'synthetic mobility restriction'})).toHaveProperty('error'));
test('no restrictions is an allowed input',()=>expect(localPlanOptions({injuries_limitations:'None'})).toHaveProperty('options'));
