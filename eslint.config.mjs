import ts from 'typescript-eslint'
export default [{ignores:['web/dist/**','node_modules/**','mobile/**']},...ts.configs.recommended,{rules:{'@typescript-eslint/no-explicit-any':'off','@typescript-eslint/no-unused-vars':['error',{argsIgnorePattern:'^_'}]}}]
