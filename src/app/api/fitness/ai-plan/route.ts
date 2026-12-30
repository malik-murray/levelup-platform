import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { generateWorkoutPlanFromCatalog } from '@/lib/fitness/workoutGenerator';
import { localPlanOptions, type LocalPlanProfile } from '@/lib/fitness/localPlanOptions';

export async function POST(request: NextRequest) {
    try {
        if (process.env.FITNESS_AI_TRAINER_ENABLED === 'false') return NextResponse.json({error:'Workout trainer is disabled'}, {status:403});
        const header = request.headers.get('authorization');
        if (!header?.startsWith('Bearer ')) return NextResponse.json({error:'Authorization header required'}, {status:401});
        const token = header.slice(7);
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
        const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
        const auth = createClient(url,key);
        const {data:{user},error:authError} = await auth.auth.getUser(token);
        if (authError || !user) return NextResponse.json({error:'Unauthorized'}, {status:401});
        const body = await request.json() as {profile?: LocalPlanProfile};
        if (!body?.profile || typeof body.profile !== 'object') return NextResponse.json({error:'Profile is required'}, {status:400});

        const result = localPlanOptions(body.profile);
        if ('error' in result) return NextResponse.json({error:result.error}, {status:422});
        const {options} = result;
        const supabase = createClient(url,key,{global:{headers:{Authorization:`Bearer ${token}`}},auth:{persistSession:false}});
        const plan = await generateWorkoutPlanFromCatalog({...options,publishedOnly:true},supabase,options.difficulty,true);
        const items = plan.filter(({exercise})=>exercise.category==='strength' &&
            (!exercise.equipment_id || (exercise.equipment && options.equipmentSlugs.includes(exercise.equipment.slug))))
            .map(item=>({exercise_slug:item.exercise.slug,sets:item.sets??2,rep_range:item.repRange??'8–12 reps',rest_seconds:item.restSeconds??60,note:item.note??null}));
        if (items.length < 4) return NextResponse.json({error:'Not enough matching exercises. Review your available equipment and select a workout manually.'},{status:422});
        await supabase.from('fitness_ai_coaching_events').insert({user_id:user.id,session_id:null,prompt_type:'plan_generation',response_id:`local-plan-${Date.now()}`,response_text:`generated_items=${items.length}`});
        return NextResponse.json({items});
    } catch {
        return NextResponse.json({error:'Failed to generate a local workout plan'}, {status:500});
    }
}
