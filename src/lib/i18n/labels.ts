// Translated names for ids that several tools show (scenes, email templates,
// campaign parts, landing mechanics). Falls back to the label from the data
// module, so a new id without a translation still reads correctly.
import { translateX } from "./index";

export const sceneName = (id: string, fallback = id) => translateX(`shared.scene.${id}`, fallback);
export const emailTemplateName = (id: string, fallback = id) => translateX(`shared.emailTemplate.${id}`, fallback);
export const partName = (id: string, fallback = id) => translateX(`shared.part.${id}`, fallback);
export const mechanicName = (id: string, fallback = id) => translateX(`shared.mechanic.${id}`, fallback);
export const kindName = (id: string, fallback = id) => translateX(`shared.kind.${id}`, fallback);

/** Деталь сцены (шаг графики): у «symbols» и «ball» название зависит от сцены. */
export const scenePartName = (sceneId: string, partId: string, fallback = partId) => {
  const own = translateX(`shared.scenePart.${sceneId}_${partId}`, "");
  return own || translateX(`shared.scenePart.${partId}`, fallback);
};
