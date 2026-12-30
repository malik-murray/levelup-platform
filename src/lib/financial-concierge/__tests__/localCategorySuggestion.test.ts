import { suggestLocalCategory } from '../localCategorySuggestion';
const categories = [
  {id:'g',name:'Groceries',type:'expense'}, {id:'d',name:'Restaurants',type:'expense'},
  {id:'s',name:'Salary',type:'income'}, {id:'t',name:'Subscriptions',type:'expense'}
];
test('learned merchant match wins and returns an allowed category',()=>expect(suggestLocalCategory('Example Store',-20,categories,[{merchant_name:'Example Store',category_id:'g'}]).categoryId).toBe('g'));
test('expense and income rules stay separate',()=>{expect(suggestLocalCategory('Salary payroll',100,categories).categoryId).toBe('s');expect(suggestLocalCategory('Salary payroll',-100,categories).categoryId).toBeNull();});
test('unique grocery rule is only a suggestion',()=>expect(suggestLocalCategory('Aldi supermarket',-34,categories)).toMatchObject({categoryId:'g',confidence:0.75}));
test('unknown, ambiguous and possible transfers remain unassigned',()=>{expect(suggestLocalCategory('Unknown',-10,categories).categoryId).toBeNull();expect(suggestLocalCategory('Zelle transfer',-20,categories,[{merchant_name:'Zelle transfer',category_id:'g'}]).categoryId).toBeNull();expect(suggestLocalCategory('Aldi',-20,[...categories,{id:'g2',name:'Groceries',type:'expense'}]).categoryId).toBeNull();});
test('learned references outside available categories are not returned',()=>expect(suggestLocalCategory('Example Store',-20,categories,[{merchant_name:'Example Store',category_id:'other-user'}]).categoryId).toBeNull());
