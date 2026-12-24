import { FIELDS_OF_UPDATE_STEP, stepOfUpdateField, updateStepsWithFields } from './update-steps';

describe('update steps', () => {
  it('gives every setting exactly one step', () => {
    const fields = Object.values(FIELDS_OF_UPDATE_STEP).flat();
    expect(new Set(fields).size).toBe(fields.length);
    expect(stepOfUpdateField('image')).toBe('resources');
    expect(stepOfUpdateField('memLim')).toBe('resources');
    expect(stepOfUpdateField('ports')).toBe('access');
    expect(stepOfUpdateField('workspaceNamespace')).toBe('safety');
  });

  it('names the steps that hold a changed setting, in step order', () => {
    expect(updateStepsWithFields([])).toEqual([]);
    expect(updateStepsWithFields(['capAdd', 'storage', 'cpuReq'])).toEqual(['resources', 'safety']);
  });

  it('refuses a setting that no step holds', () => {
    expect(() => stepOfUpdateField('name' as never)).toThrow('No update step');
  });
});
