/** Work for new positions in a browser: takes the place of expo-task-manager there (location.ts runs it). */
import type { TaskManagerTaskExecutor } from 'expo-task-manager';

const tasks = new Map<string, TaskManagerTaskExecutor<any>>();
export const defineTask = (name: string, run: TaskManagerTaskExecutor<any>) => void tasks.set(name, run);
export const isTaskDefined = (name: string) => tasks.has(name);
export const taskFor = (name: string) => tasks.get(name);
