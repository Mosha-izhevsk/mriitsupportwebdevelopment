"use strict";

const storageKey = "tasks";
const todoForm = document.querySelector("#todo-form");
const todoInput = document.querySelector("#todo-input");
const todoStatus = document.querySelector("#todo-status");
const taskList = document.querySelector("#task-list");
const taskCount = document.querySelector("#task-count");
const taskSummary = document.querySelector("#task-summary");
const taskTotal = document.querySelector("#task-total");
const taskCompleted = document.querySelector("#task-completed");
const emptyMessage = document.querySelector("#todo-empty");

function loadTasks() {
  try {
    const savedTasks = localStorage.getItem(storageKey);
    if (!savedTasks) return [];

    const parsedTasks = JSON.parse(savedTasks);
    if (!Array.isArray(parsedTasks)) return [];

    return parsedTasks.filter((task) =>
      task &&
      (typeof task.id === "string" || (typeof task.id === "number" && Number.isFinite(task.id))) &&
      typeof task.text === "string" &&
      typeof task.completed === "boolean"
    );
  } catch {
    todoStatus.textContent = "Saved tasks could not be read. You can still add new tasks.";
    todoStatus.dataset.state = "error";
    return [];
  }
}

let tasks = loadTasks();

function saveTasks() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(tasks));
    todoStatus.textContent = "";
    todoStatus.dataset.state = "";
  } catch {
    todoStatus.textContent = "Changes could not be saved in this browser.";
    todoStatus.dataset.state = "error";
  }
}

function createTaskItem(task) {
  const item = document.createElement("li");
  item.className = "task-item";

  const label = document.createElement("label");
  label.className = "task-label";

  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  checkbox.checked = task.completed;
  checkbox.setAttribute("aria-label", `Mark "${task.text}" ${task.completed ? "active" : "completed"}`);
  checkbox.addEventListener("change", () => {
    tasks = tasks.map((currentTask) =>
      currentTask.id === task.id ? { ...currentTask, completed: checkbox.checked } : currentTask
    );
    saveTasks();
    renderTasks();
  });

  const text = document.createElement("span");
  text.className = task.completed ? "task-text is-complete" : "task-text";
  text.textContent = task.text;
  label.append(checkbox, text);

  const deleteButton = document.createElement("button");
  deleteButton.className = "delete-task";
  deleteButton.type = "button";
  deleteButton.textContent = "Delete";
  deleteButton.setAttribute("aria-label", `Delete "${task.text}"`);
  deleteButton.addEventListener("click", () => {
    tasks = tasks.filter((currentTask) => currentTask.id !== task.id);
    saveTasks();
    renderTasks();
    todoInput.focus();
  });

  item.append(label, deleteButton);
  return item;
}

function renderTasks() {
  taskList.replaceChildren(...tasks.map(createTaskItem));
  const activeCount = tasks.filter((task) => !task.completed).length;
  const completedCount = tasks.length - activeCount;

  taskCount.textContent = `${activeCount} active`;
  taskTotal.textContent = `Total: ${tasks.length} ${tasks.length === 1 ? "task" : "tasks"}`;
  taskCompleted.textContent = `Completed: ${completedCount}`;
  emptyMessage.hidden = tasks.length > 0;
  taskSummary.hidden = tasks.length === 0;
}

todoForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const text = todoInput.value.trim();

  if (!text) {
    todoInput.focus();
    todoStatus.textContent = "Enter a task before adding it.";
    todoStatus.dataset.state = "error";
    return;
  }

  tasks.push({
    id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    text,
    completed: false,
  });
  saveTasks();
  renderTasks();
  todoForm.reset();
  todoInput.focus();
});

renderTasks();
