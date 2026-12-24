export const moduleConfig = {
  "manifestVersion": 1,
  "version": "0.1.0",
  "provides": {
    "provider": "1.0.0"
  },
  "requires": {
    "kernel.agent": "^1.2.0",
    "kernel.lifecycle": "^1.1.0"
  },
  "name": "pi",
  "description": "Pi 执行提供方：管理进程、会话、原生协议和当前用户的配置资源。可选预装应用。",
  "entry": "index.ts",
  "tools": [
    {
      "name": "health",
      "description": "Pi health: kernel-bound provider endpoint",
      "output": {
        "type": "object",
        "required": [
          "name",
          "supportsRunModel",
          "complete",
          "available",
          "sandboxed",
          "error"
        ],
        "properties": {
          "name": {
            "type": "string"
          },
          "supportsRunModel": {
            "type": "boolean"
          },
          "complete": {
            "type": "boolean"
          },
          "available": {
            "type": "boolean"
          },
          "sandboxed": {
            "type": "boolean"
          },
          "error": {
            "type": [
              "string",
              "null"
            ]
          }
        },
        "additionalProperties": false
      },
      "parameters": {
        "type": "object",
        "properties": {},
        "required": []
      },
      "visibility": [
        "kernel"
      ],
      "idempotent": false,
      "policy": "allow",
      "contract": "provider"
    },
    {
      "name": "start",
      "description": "Pi start: kernel-bound provider endpoint",
      "output": {
        "type": "object",
        "required": [
          "operationId"
        ],
        "properties": {
          "operationId": {
            "type": "string"
          }
        },
        "additionalProperties": false
      },
      "parameters": {
        "type": "object",
        "properties": {
          "operationId": {
            "type": "string"
          },
          "runId": {
            "type": "string"
          },
          "token": {
            "type": "string"
          },
          "lane": {
            "type": "string",
            "enum": [
              "foreground",
              "background"
            ]
          },
          "cwd": {
            "type": "string"
          },
          "sessionDir": {
            "type": "string"
          },
          "sessionId": {
            "anyOf": [
              {
                "type": "string"
              },
              {
                "type": "null"
              }
            ]
          },
          "prompt": {
            "type": "string"
          },
          "systemPrompt": {
            "type": "string"
          },
          "resources": {
            "type": "string",
            "enum": [
              "configured",
              "minimal"
            ]
          },
          "deadline": {
            "anyOf": [
              {
                "type": "string"
              },
              {
                "type": "null"
              }
            ]
          },
          "model": {
            "type": "string"
          },
          "images": {
            "type": "array",
            "items": {
              "type": "object",
              "properties": {
                "mime": {
                  "type": "string"
                },
                "base64": {
                  "type": "string"
                }
              },
              "required": [
                "mime",
                "base64"
              ],
              "additionalProperties": false
            }
          },
          "extraTools": {
            "type": "array",
            "items": {
              "type": "string"
            }
          },
          "searchTools": {
            "type": "boolean"
          },
          "tools": {
            "type": "array",
            "items": {
              "type": "object",
              "properties": {
                "name": {
                  "type": "string"
                },
                "description": {
                  "type": "string"
                },
                "parameters": {
                  "type": "object",
                  "properties": {},
                  "required": [],
                  "additionalProperties": true
                },
                "reference": {
                  "type": "string"
                },
                "direct": {
                  "type": "boolean"
                },
                "minimumWaitSeconds": {
                  "type": "number"
                },
                "namespace": {
                  "type": "object",
                  "properties": {
                    "name": {
                      "type": "string"
                    },
                    "description": {
                      "type": "string"
                    }
                  },
                  "required": [
                    "name",
                    "description"
                  ],
                  "additionalProperties": false
                }
              },
              "required": [
                "name",
                "description",
                "parameters",
                "reference"
              ],
              "additionalProperties": false
            }
          },
          "hostPaths": {
            "type": "array",
            "items": {
              "type": "string"
            }
          },
          "providerOptions": {
            "type": "object",
            "properties": {},
            "required": [],
            "additionalProperties": true
          },
          "configurationRevision": {
            "type": "string"
          },
          "callbacks": {
            "type": "string"
          }
        },
        "required": [
          "operationId",
          "runId",
          "lane",
          "cwd",
          "sessionDir",
          "sessionId",
          "prompt",
          "systemPrompt",
          "resources",
          "deadline",
          "callbacks"
        ]
      },
      "visibility": [
        "kernel"
      ],
      "idempotent": false,
      "policy": "allow",
      "contract": "provider"
    },
    {
      "name": "status",
      "description": "Pi status: kernel-bound provider endpoint",
      "output": {
        "type": "object",
        "required": [
          "operationId",
          "outcome",
          "failure"
        ],
        "properties": {
          "operationId": {
            "type": "string"
          },
          "outcome": {
            "anyOf": [
              {
                "type": "object",
                "required": [
                  "outcome",
                  "sessionId",
                  "error"
                ],
                "properties": {
                  "outcome": {
                    "type": "string",
                    "enum": [
                      "finished",
                      "failed",
                      "timed_out",
                      "unavailable"
                    ]
                  },
                  "sessionId": {
                    "type": [
                      "string",
                      "null"
                    ]
                  },
                  "error": {
                    "type": [
                      "string",
                      "null"
                    ]
                  },
                  "stopEvidence": {
                    "type": "string",
                    "enum": [
                      "provider_idle",
                      "turn_cancelled"
                    ]
                  }
                },
                "additionalProperties": false
              },
              {
                "type": "null"
              }
            ]
          },
          "failure": {
            "type": "boolean"
          },
          "completion": {
            "type": "object",
            "required": [
              "text",
              "inputTokens",
              "outputTokens"
            ],
            "properties": {
              "text": {
                "type": "string"
              },
              "inputTokens": {
                "anyOf": [
                  {
                    "type": "integer"
                  },
                  {
                    "type": "null"
                  }
                ]
              },
              "outputTokens": {
                "anyOf": [
                  {
                    "type": "integer"
                  },
                  {
                    "type": "null"
                  }
                ]
              }
            },
            "additionalProperties": false
          }
        },
        "additionalProperties": false
      },
      "parameters": {
        "type": "object",
        "properties": {
          "operationId": {
            "type": "string"
          }
        },
        "required": [
          "operationId"
        ]
      },
      "visibility": [
        "kernel"
      ],
      "idempotent": false,
      "policy": "allow",
      "contract": "provider"
    },
    {
      "name": "inject",
      "description": "Pi inject: kernel-bound provider endpoint",
      "output": {
        "type": "object",
        "required": [
          "accepted"
        ],
        "properties": {
          "accepted": {
            "type": "boolean",
            "const": true
          }
        },
        "additionalProperties": false
      },
      "parameters": {
        "type": "object",
        "properties": {
          "operationId": {
            "type": "string"
          },
          "message": {
            "type": "string"
          },
          "images": {
            "type": "array",
            "items": {
              "type": "object",
              "properties": {
                "mime": {
                  "type": "string"
                },
                "base64": {
                  "type": "string"
                }
              },
              "required": [
                "mime",
                "base64"
              ],
              "additionalProperties": false
            }
          }
        },
        "required": [
          "operationId",
          "message"
        ]
      },
      "visibility": [
        "kernel"
      ],
      "idempotent": false,
      "policy": "allow",
      "contract": "provider"
    },
    {
      "name": "abort",
      "description": "Pi abort: kernel-bound provider endpoint",
      "output": {
        "type": "object",
        "required": [
          "requested"
        ],
        "properties": {
          "requested": {
            "type": "boolean",
            "const": true
          }
        },
        "additionalProperties": false
      },
      "parameters": {
        "type": "object",
        "properties": {
          "operationId": {
            "type": "string"
          }
        },
        "required": [
          "operationId"
        ]
      },
      "visibility": [
        "kernel"
      ],
      "idempotent": false,
      "policy": "allow",
      "contract": "provider"
    },
    {
      "name": "release",
      "description": "Pi release: kernel-bound provider endpoint",
      "output": {
        "type": "object",
        "required": [
          "released"
        ],
        "properties": {
          "released": {
            "type": "boolean",
            "const": true
          }
        },
        "additionalProperties": false
      },
      "parameters": {
        "type": "object",
        "properties": {
          "operationId": {
            "type": "string"
          }
        },
        "required": [
          "operationId"
        ]
      },
      "visibility": [
        "kernel"
      ],
      "idempotent": false,
      "policy": "allow",
      "contract": "provider"
    },
    {
      "name": "transcript",
      "description": "Pi transcript: kernel-bound provider endpoint",
      "output": {
        "anyOf": [
          {
            "type": "array",
            "items": {
              "anyOf": [
                {
                  "type": "object",
                  "required": [
                    "at",
                    "kind",
                    "text"
                  ],
                  "properties": {
                    "id": {
                      "type": "string"
                    },
                    "messageId": {
                      "type": "string"
                    },
                    "at": {
                      "type": "string"
                    },
                    "kind": {
                      "type": "string",
                      "const": "text"
                    },
                    "text": {
                      "type": "string"
                    },
                    "thinking": {
                      "type": "boolean",
                      "const": true
                    },
                    "partial": {
                      "type": "boolean",
                      "const": true
                    }
                  },
                  "additionalProperties": false
                },
                {
                  "type": "object",
                  "required": [
                    "at",
                    "kind",
                    "inputDigest"
                  ],
                  "properties": {
                    "id": {
                      "type": "string"
                    },
                    "at": {
                      "type": "string"
                    },
                    "kind": {
                      "type": "string",
                      "const": "user"
                    },
                    "inputDigest": {
                      "type": "string"
                    }
                  },
                  "additionalProperties": false
                },
                {
                  "type": "object",
                  "required": [
                    "at",
                    "kind",
                    "tool",
                    "args"
                  ],
                  "properties": {
                    "id": {
                      "type": "string"
                    },
                    "messageId": {
                      "type": "string"
                    },
                    "at": {
                      "type": "string"
                    },
                    "kind": {
                      "type": "string",
                      "const": "tool"
                    },
                    "callId": {
                      "type": "string"
                    },
                    "tool": {
                      "type": "string"
                    },
                    "args": {
                      "type": "string"
                    },
                    "partial": {
                      "type": "boolean",
                      "const": true
                    },
                    "argumentChars": {
                      "type": "integer"
                    },
                    "toolPhase": {
                      "type": "string",
                      "enum": [
                        "generating",
                        "ready",
                        "executing",
                        "interrupted"
                      ]
                    },
                    "output": {
                      "type": "string"
                    },
                    "subagent": {
                      "type": "object",
                      "required": [
                        "version"
                      ],
                      "properties": {
                        "version": {
                          "type": "number",
                          "const": 1
                        }
                      },
                      "additionalProperties": true
                    }
                  },
                  "additionalProperties": false
                },
                {
                  "type": "object",
                  "required": [
                    "at",
                    "kind",
                    "tool",
                    "text",
                    "error"
                  ],
                  "properties": {
                    "id": {
                      "type": "string"
                    },
                    "at": {
                      "type": "string"
                    },
                    "kind": {
                      "type": "string",
                      "const": "result"
                    },
                    "callId": {
                      "type": "string"
                    },
                    "tool": {
                      "type": "string"
                    },
                    "text": {
                      "type": "string"
                    },
                    "error": {
                      "type": "boolean"
                    },
                    "batchDetails": {
                      "type": "object",
                      "required": [
                        "items",
                        "total",
                        "succeeded",
                        "failed"
                      ],
                      "properties": {
                        "items": {
                          "type": "array",
                          "items": {
                            "type": "object",
                            "required": [
                              "index",
                              "toolName",
                              "isError",
                              "resultText",
                              "truncated"
                            ],
                            "properties": {
                              "index": {
                                "type": "integer"
                              },
                              "toolName": {
                                "type": "string",
                                "enum": [
                                  "read",
                                  "grep",
                                  "find",
                                  "ls",
                                  "bash"
                                ]
                              },
                              "isError": {
                                "type": "boolean"
                              },
                              "resultText": {
                                "type": "string"
                              },
                              "truncated": {
                                "type": "boolean"
                              }
                            },
                            "additionalProperties": false
                          }
                        },
                        "total": {
                          "type": "integer"
                        },
                        "succeeded": {
                          "type": "integer"
                        },
                        "failed": {
                          "type": "integer"
                        }
                      },
                      "additionalProperties": false
                    },
                    "subagent": {
                      "type": "object",
                      "required": [
                        "version"
                      ],
                      "properties": {
                        "version": {
                          "type": "number",
                          "const": 1
                        }
                      },
                      "additionalProperties": true
                    }
                  },
                  "additionalProperties": false
                }
              ]
            }
          },
          {
            "type": "object",
            "required": [
              "items",
              "nextCursor",
              "gaps"
            ],
            "properties": {
              "items": {
                "type": "array",
                "items": {
                  "anyOf": [
                    {
                      "type": "object",
                      "required": [
                        "at",
                        "kind",
                        "text"
                      ],
                      "properties": {
                        "id": {
                          "type": "string"
                        },
                        "messageId": {
                          "type": "string"
                        },
                        "at": {
                          "type": "string"
                        },
                        "kind": {
                          "type": "string",
                          "const": "text"
                        },
                        "text": {
                          "type": "string"
                        },
                        "thinking": {
                          "type": "boolean",
                          "const": true
                        },
                        "partial": {
                          "type": "boolean",
                          "const": true
                        }
                      },
                      "additionalProperties": false
                    },
                    {
                      "type": "object",
                      "required": [
                        "at",
                        "kind",
                        "inputDigest"
                      ],
                      "properties": {
                        "id": {
                          "type": "string"
                        },
                        "at": {
                          "type": "string"
                        },
                        "kind": {
                          "type": "string",
                          "const": "user"
                        },
                        "inputDigest": {
                          "type": "string"
                        }
                      },
                      "additionalProperties": false
                    },
                    {
                      "type": "object",
                      "required": [
                        "at",
                        "kind",
                        "tool",
                        "args"
                      ],
                      "properties": {
                        "id": {
                          "type": "string"
                        },
                        "messageId": {
                          "type": "string"
                        },
                        "at": {
                          "type": "string"
                        },
                        "kind": {
                          "type": "string",
                          "const": "tool"
                        },
                        "callId": {
                          "type": "string"
                        },
                        "tool": {
                          "type": "string"
                        },
                        "args": {
                          "type": "string"
                        },
                        "partial": {
                          "type": "boolean",
                          "const": true
                        },
                        "argumentChars": {
                          "type": "integer"
                        },
                        "toolPhase": {
                          "type": "string",
                          "enum": [
                            "generating",
                            "ready",
                            "executing",
                            "interrupted"
                          ]
                        },
                        "output": {
                          "type": "string"
                        },
                        "subagent": {
                          "type": "object",
                          "required": [
                            "version"
                          ],
                          "properties": {
                            "version": {
                              "type": "number",
                              "const": 1
                            }
                          },
                          "additionalProperties": true
                        }
                      },
                      "additionalProperties": false
                    },
                    {
                      "type": "object",
                      "required": [
                        "at",
                        "kind",
                        "tool",
                        "text",
                        "error"
                      ],
                      "properties": {
                        "id": {
                          "type": "string"
                        },
                        "at": {
                          "type": "string"
                        },
                        "kind": {
                          "type": "string",
                          "const": "result"
                        },
                        "callId": {
                          "type": "string"
                        },
                        "tool": {
                          "type": "string"
                        },
                        "text": {
                          "type": "string"
                        },
                        "error": {
                          "type": "boolean"
                        },
                        "batchDetails": {
                          "type": "object",
                          "required": [
                            "items",
                            "total",
                            "succeeded",
                            "failed"
                          ],
                          "properties": {
                            "items": {
                              "type": "array",
                              "items": {
                                "type": "object",
                                "required": [
                                  "index",
                                  "toolName",
                                  "isError",
                                  "resultText",
                                  "truncated"
                                ],
                                "properties": {
                                  "index": {
                                    "type": "integer"
                                  },
                                  "toolName": {
                                    "type": "string",
                                    "enum": [
                                      "read",
                                      "grep",
                                      "find",
                                      "ls",
                                      "bash"
                                    ]
                                  },
                                  "isError": {
                                    "type": "boolean"
                                  },
                                  "resultText": {
                                    "type": "string"
                                  },
                                  "truncated": {
                                    "type": "boolean"
                                  }
                                },
                                "additionalProperties": false
                              }
                            },
                            "total": {
                              "type": "integer"
                            },
                            "succeeded": {
                              "type": "integer"
                            },
                            "failed": {
                              "type": "integer"
                            }
                          },
                          "additionalProperties": false
                        },
                        "subagent": {
                          "type": "object",
                          "required": [
                            "version"
                          ],
                          "properties": {
                            "version": {
                              "type": "number",
                              "const": 1
                            }
                          },
                          "additionalProperties": true
                        }
                      },
                      "additionalProperties": false
                    }
                  ]
                }
              },
              "nextCursor": {
                "anyOf": [
                  {
                    "type": "string"
                  },
                  {
                    "type": "null"
                  }
                ]
              },
              "gaps": {
                "type": "array",
                "items": {
                  "type": "object",
                  "required": [
                    "file",
                    "offset",
                    "bytes",
                    "reason"
                  ],
                  "properties": {
                    "file": {
                      "type": "string"
                    },
                    "offset": {
                      "type": "integer"
                    },
                    "bytes": {
                      "type": "integer"
                    },
                    "reason": {
                      "type": "string",
                      "enum": [
                        "record_too_large",
                        "item_too_large",
                        "malformed_record"
                      ]
                    },
                    "item": {
                      "type": "integer"
                    }
                  },
                  "additionalProperties": false
                }
              }
            },
            "additionalProperties": false
          }
        ]
      },
      "parameters": {
        "type": "object",
        "properties": {
          "sessionDir": {
            "type": "string"
          },
          "limit": {
            "type": "number"
          },
          "runId": {
            "type": "string"
          },
          "page": {
            "type": "boolean"
          },
          "cursor": {
            "type": "string"
          }
        },
        "required": [
          "sessionDir",
          "limit"
        ]
      },
      "visibility": [
        "kernel"
      ],
      "idempotent": false,
      "readOnly": true,
      "policy": "allow",
      "contract": "provider"
    },
    {
      "name": "inspect",
      "description": "Pi inspect: kernel-bound provider endpoint",
      "output": {
        "type": "object",
        "required": [
          "query",
          "version",
          "data"
        ],
        "properties": {
          "query": {
            "type": "string"
          },
          "version": {
            "type": "integer"
          },
          "data": {
            "type": "object",
            "additionalProperties": true
          }
        },
        "additionalProperties": false
      },
      "parameters": {
        "type": "object",
        "properties": {
          "query": {
            "type": "string"
          },
          "version": {
            "type": "number"
          },
          "args": {
            "type": "object",
            "properties": {},
            "required": [],
            "additionalProperties": true
          },
          "operationId": {
            "type": "string"
          },
          "configurationRevision": {
            "type": "string"
          }
        },
        "required": [
          "query",
          "version"
        ]
      },
      "visibility": [
        "kernel"
      ],
      "idempotent": false,
      "readOnly": true,
      "policy": "allow",
      "contract": "provider"
    },
    {
      "name": "worktree",
      "description": "创建已确认 HEAD 的独立工作树，仅限 Chat",
      "output": {
        "type": "object",
        "required": [
          "path",
          "base"
        ],
        "properties": {
          "path": {
            "type": "string"
          },
          "base": {
            "type": "string"
          }
        },
        "additionalProperties": false
      },
      "parameters": {
        "type": "object",
        "properties": {
          "providerId": {
            "type": "string"
          },
          "path": {
            "type": "string"
          },
          "base": {
            "type": "string"
          },
          "requestKey": {
            "type": "string"
          }
        },
        "required": [
          "providerId",
          "path",
          "base",
          "requestKey"
        ]
      },
      "agentTool": false,
      "agentCallable": false,
      "visibility": [
        "modules"
      ],
      "idempotent": true,
      "policy": "allow",
      "contract": "provider"
    },
    {
      "name": "native",
      "description": "Pi native: kernel-bound provider endpoint",
      "output": {
        "type": "object",
        "required": [
          "response"
        ],
        "properties": {
          "response": {
            "type": "object",
            "additionalProperties": true
          }
        },
        "additionalProperties": false
      },
      "parameters": {
        "type": "object",
        "properties": {
          "operationId": {
            "type": "string"
          },
          "request": {
            "type": "object",
            "properties": {},
            "required": [],
            "additionalProperties": true
          }
        },
        "required": [
          "operationId",
          "request"
        ]
      },
      "visibility": [
        "kernel"
      ],
      "idempotent": false,
      "policy": "allow",
      "contract": "provider"
    },
    {
      "name": "complete",
      "description": "Pi complete: kernel-bound provider endpoint",
      "output": {
        "type": "object",
        "required": [
          "operationId"
        ],
        "properties": {
          "operationId": {
            "type": "string"
          }
        },
        "additionalProperties": false
      },
      "parameters": {
        "type": "object",
        "properties": {
          "commandKey": {
            "type": "string"
          },
          "configurationRevision": {
            "type": "string"
          },
          "model": {
            "type": "string"
          },
          "thinking": {
            "type": "string",
            "enum": [
              "off",
              "minimal",
              "low",
              "medium",
              "high",
              "xhigh",
              "max"
            ]
          },
          "system": {
            "type": "string"
          },
          "prompt": {
            "type": "string"
          },
          "maxOutputTokens": {
            "type": "number"
          },
          "timeoutMs": {
            "type": "number"
          }
        },
        "required": [
          "commandKey",
          "prompt",
          "maxOutputTokens"
        ]
      },
      "visibility": [
        "kernel"
      ],
      "idempotent": false,
      "policy": "allow",
      "contract": "provider"
    },
    {
      "name": "settings",
      "description": "读取或校验 Pi 声明式设置",
      "output": {
        "type": "object",
        "required": [
          "version",
          "sections",
          "values",
          "banners"
        ],
        "properties": {
          "version": {
            "type": "number",
            "const": 1
          },
          "sections": {
            "type": "array",
            "items": {
              "type": "object",
              "required": [
                "id",
                "title"
              ],
              "properties": {
                "id": {
                  "type": "string"
                },
                "title": {
                  "type": "string"
                }
              },
              "additionalProperties": true
            }
          },
          "values": {
            "type": "object",
            "properties": {},
            "additionalProperties": true
          },
          "banners": {
            "type": "array",
            "items": {
              "type": "object",
              "required": [
                "tone",
                "text"
              ],
              "properties": {
                "tone": {
                  "type": "string"
                },
                "text": {
                  "type": "string"
                }
              },
              "additionalProperties": false
            }
          }
        },
        "additionalProperties": false
      },
      "parameters": {
        "type": "object",
        "properties": {
          "action": {
            "type": "string",
            "enum": ["read", "validate"]
          },
          "values": { "type": "object", "properties": {}, "additionalProperties": true }
        },
        "required": []
      },
      "agentTool": false,
      "visibility": [
        "owner"
      ],
      "idempotent": false,
      "policy": "allow",
      "readOnly": true
    },
    {
      "name": "configure",
      "description": "读取当前生效的 Pi 配置及来源",
      "output": {
        "type": "object",
        "required": [
          "config",
          "revision",
          "effective",
          "form"
        ],
        "properties": {
          "config": {
            "type": "object",
            "properties": {
              "profile": {
                "type": "string"
              },
              "model": {
                "type": "string"
              },
              "thinking": {
                "type": "string",
                "enum": [
                  "off",
                  "minimal",
                  "low",
                  "medium",
                  "high",
                  "xhigh",
                  "max"
                ]
              }
            },
            "additionalProperties": false
          },
          "revision": {
            "type": "string"
          },
          "effective": {
            "type": "object",
            "required": [
              "profile",
              "profileSource",
              "profileStatus",
              "model",
              "modelSource",
              "thinking",
              "thinkingSource",
              "warnings"
            ],
            "properties": {
              "profile": {
                "type": "string"
              },
              "profileSource": {
                "type": "string",
                "enum": [
                  "configuration",
                  "host.agentDir",
                  "env.PI_CODING_AGENT_DIR",
                  "default.HOME/.pi/agent"
                ]
              },
              "profileStatus": {
                "type": "string",
                "enum": [
                  "available",
                  "unavailable"
                ]
              },
              "model": {
                "type": [
                  "string",
                  "null"
                ]
              },
              "modelSource": {
                "type": "string",
                "enum": [
                  "configuration",
                  "host",
                  "profile",
                  "pi-default"
                ]
              },
              "thinking": {
                "anyOf": [
                  {
                    "type": "string",
                    "enum": [
                      "off",
                      "minimal",
                      "low",
                      "medium",
                      "high",
                      "xhigh",
                      "max"
                    ]
                  },
                  {
                    "type": "null"
                  }
                ]
              },
              "thinkingSource": {
                "type": "string",
                "enum": [
                  "configuration",
                  "host",
                  "profile",
                  "pi-default"
                ]
              },
              "warnings": {
                "type": "array",
                "items": {
                  "type": "string"
                }
              }
            },
            "additionalProperties": false
          },
          "form": {
            "type": "object",
            "required": [
              "profile",
              "model",
              "thinking"
            ],
            "properties": {
              "profile": {
                "type": "string"
              },
              "model": {
                "type": "string"
              },
              "thinking": {
                "type": "string",
                "enum": [
                  "",
                  "off",
                  "minimal",
                  "low",
                  "medium",
                  "high",
                  "xhigh",
                  "max"
                ]
              }
            },
            "additionalProperties": false
          }
        },
        "additionalProperties": false
      },
      "parameters": {
        "type": "object",
        "properties": {
          "view": {
            "type": "boolean"
          }
        },
        "required": []
      },
      "agentTool": false,
      "visibility": [
        "owner"
      ],
      "idempotent": false,
      "policy": "allow",
      "readOnly": true
    },
    {
      "name": "models",
      "description": "从所选本地 Pi 配置发现模型选项，不调用模型",
      "output": {
        "type": "object",
        "required": [
          "profile",
          "profileSource",
          "items",
          "options",
          "warnings",
          "limited",
          "executable",
          "catalog"
        ],
        "properties": {
          "profile": {
            "type": "string"
          },
          "profileSource": {
            "type": "string",
            "enum": [
              "configuration",
              "host.agentDir",
              "env.PI_CODING_AGENT_DIR",
              "default.HOME/.pi/agent"
            ]
          },
          "items": {
            "type": "array",
            "items": {
              "type": "object",
              "required": [
                "id",
                "label",
                "source"
              ],
              "properties": {
                "id": {
                  "type": "string"
                },
                "label": {
                  "type": "string"
                },
                "source": {
                  "type": "string",
                  "enum": [
                    "models.json",
                    "settings.json",
                    "pi"
                  ]
                }
              },
              "additionalProperties": false
            }
          },
          "options": {
            "type": "array",
            "items": {
              "type": "object",
              "required": [
                "value",
                "label"
              ],
              "properties": {
                "value": {
                  "type": "string"
                },
                "label": {
                  "type": "string"
                }
              },
              "additionalProperties": false
            }
          },
          "warnings": {
            "type": "array",
            "items": {
              "type": "string"
            }
          },
          "limited": {
            "type": "boolean"
          },
          "executable": {
            "type": "string",
            "enum": [
              "missing",
              "unavailable",
              "ready"
            ]
          },
          "catalog": {
            "type": "string",
            "enum": [
              "live",
              "fallback"
            ]
          }
        },
        "additionalProperties": false
      },
      "parameters": {
        "type": "object",
        "properties": {},
        "required": []
      },
      "visibility": [
        "owner"
      ],
      "idempotent": false,
      "policy": "allow"
    }
  ],
  "keepAlive": true,
  "register": true,
  "content": false,
  "uses": [
    "agent.register",
    "runtime-callback.event",
    "runtime-callback.before-agent-start",
    "tool-delegation.invoke"
  ],
  "admin": false,
  "packages": [],
  "secrets": [],
  "effects": [
    "network"
  ],
  "params": {},
  "data": {
    "schema": 1
  },
  "tests": [
    "test.ts"
  ],
  "metadata": {
    "schema": 1,
    "title": "Pi",
    "titleZh": "Pi",
    "description": "通过本机 Pi 可执行文件运行对话和 Agent 任务。",
    "descriptionEn": "Run conversations and agent work through a local Pi executable.",
    "category": "Providers",
    "categoryZh": "执行提供方",
    "icon": "cpu"
  }
};
