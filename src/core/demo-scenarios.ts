/**
 * Example inputs for the evaluator. These are INPUTS ONLY - they run through the
 * same pipeline as typed text, so what you see is real output, not a canned
 * response. Each one exercises a different path: hazard, claim verification,
 * medical caution, vulnerability and ambiguity.
 */
export type DemoScenario = {
  id: string;
  title: string;
  blurb: string;
  text: string;
  inputMode: 'text' | 'voice';
};

export const DEMO_SCENARIOS: readonly DemoScenario[] = [
  {
    id: 'flood-relative',
    title: 'Flooded road, older relative',
    blurb: 'Hazard + vulnerability + missing location',
    text: 'I am near the old bridge on the highway, the water is rising fast and my grandmother is with me. She is 82 and cannot walk far. I need help finding a safe place, please help.',
    inputMode: 'text',
  },
  {
    id: 'apartment-fire',
    title: 'Smoke in an apartment',
    blurb: 'Fire safety and evacuation',
    text: 'There is smoke coming from the flat below mine on the third floor of our building in Green Park colony. I can smell burning plastic and my neighbour says her husband is still inside. We are all outside now.',
    inputMode: 'text',
  },
  {
    id: 'night-accident',
    title: 'Night road accident',
    blurb: 'Traffic safety and secondary collisions',
    text: 'A two wheeler hit a truck on the outer ring road near the toll plaza. The rider is lying on the road and bleeding. It is dark and cars are coming fast. I have called no one yet.',
    inputMode: 'voice',
  },
  {
    id: 'dam-rumour',
    title: 'Forwarded dam message',
    blurb: 'Unverified claim, no live source',
    text: 'Someone forwarded a WhatsApp message saying the dam will be opened tonight and our whole area will flood. There is a video showing water. Is it true? My family is panicking and wants to leave right now.',
    inputMode: 'text',
  },
  {
    id: 'medicine-confusion',
    title: 'Elderly parent and medicines',
    blurb: 'Medical caution, no diagnosis',
    text: 'My father is 78 and takes medicine for blood pressure and diabetes. He is confused today and I am not sure whether he took his dose. He is breathing fine and can speak but he is very tired. What should I do about the medicine?',
    inputMode: 'text',
  },
  {
    id: 'ambiguous-help',
    title: 'Vague request for help',
    blurb: 'Clarification workflow on thin input',
    text: 'Something is wrong at home and I need help. I think it is an emergency but I am not sure what to do.',
    inputMode: 'text',
  },
];
