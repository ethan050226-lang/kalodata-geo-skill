function answerbitTitle(observation) {
  const candidates = [observation.list, observation.detail, observation.record?.source_title]
    .filter(Boolean).filter(value => typeof value.title_id === 'string' && value.title_id.trim()
      && typeof value.title_name === 'string' && value.title_name.trim());
  if (!candidates.length || candidates.some(value => value.title_id !== candidates[0].title_id
    || value.title_name !== candidates[0].title_name)) return null;
  return { title_id: candidates[0].title_id, title_name: candidates[0].title_name, basis: 'answerbit' };
}

module.exports={answerbitTitle};
